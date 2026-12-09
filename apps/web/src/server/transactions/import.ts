import Papa from "papaparse";
import { z } from "zod";
import { refreshDetection } from "../anomaly/service";
import { requireRole } from "../auth/access";
import type { Database } from "../db/client";
import { importJobs } from "../db/schema";
import { audit, conflict, grams, invalid, mutate, ownedBy, transactionWriters, weightSql, type Mutation } from "../domain/context";
import { RequestError } from "../http";
import { advancePreview, insertTransaction, previewRow, transactionState } from "./service";

const required = ["type", "seasonId", "supplierId", "occurredAt", "weightKg", "externalRef"];
const optional = ["counterpartyId", "sourcePlotId", "lotId", "sourceLotId", "targetLotId", "vehicleId", "documentNumber", "moisturePct"];
const csvSchema = z.object({
  filename: z.string().trim().min(1).max(255), mode: z.enum(["preview", "commit"]),
  csv: z.string().min(1), acknowledgeWarnings: z.boolean().default(false),
});

export function parseTransactionCsv(input: string) {
  if (Buffer.byteLength(input) > 4_000_000) throw new RequestError(413, "ไฟล์ต้องไม่เกิน 4 MB");
  const { data, errors } = Papa.parse<string[]>(input, { delimiter: ",", skipEmptyLines: "greedy", preview: 20_002 });
  if (data.length > 20_001) throw new RequestError(413, "CSV ต้องมีไม่เกิน 20,000 แถวข้อมูล");
  const header = data.shift()?.map((field) => field.trim()) ?? [];
  if (errors.some(({ row }) => row === 0) || new Set(header).size !== header.length || !required.every((field) => header.includes(field))
    || !header.every((field) => required.includes(field) || optional.includes(field))) {
    throw invalid("หัวคอลัมน์ CSV ไม่ตรงกับเทมเพลต");
  }
  if (!data.length) throw invalid("CSV ไม่มีแถวข้อมูล");
  const byRow = new Map(errors.map((error) => [error.row, error.message]));
  return data.map((columns, index) => {
    const line = index + 2;
    if (columns.length !== header.length || byRow.has(index + 1)) return { line, error: "จำนวนคอลัมน์หรือรูปแบบ CSV ไม่ถูกต้อง" };
    const fields = Object.fromEntries(header.flatMap((field, i) => {
      const text = columns[i].trim();
      if (!text) return [];
      return [[field, field === "weightKg" || field === "moisturePct"
        ? (/^[+-]?\d+(\.\d+)?$/.test(text) ? Number(text) : NaN) : text]];
    }));
    return { line, fields };
  });
}

export async function importTransactions(db: Database, ctx: Mutation, input: unknown, intakeOnly = false) {
  const { mode, filename, csv, acknowledgeWarnings } = csvSchema.parse(input);
  requireRole(ctx.actor, transactionWriters);
  const rows = parseTransactionCsv(csv);
  type Plan = ReturnType<typeof previewRow>;
  type Result = { row: number; status: "VALID" | "INVALID" | "SKIPPED" | "INSERTED"; code?: string; label?: string; error?: string; warnings?: Plan["warnings"] };
  const actor = ctx.actor;
  function planRow(state: Awaited<ReturnType<typeof transactionState>>, entry: (typeof rows)[number]) {
    if (entry.error) throw invalid(entry.error);
    if (intakeOnly && entry.fields?.type !== "INTAKE") throw invalid("ไฟล์รับเข้าโรงงานต้องใช้ประเภท INTAKE");
    const plan = previewRow(state, actor, { ...entry.fields, acknowledgeWarnings });
    if (!plan.ref) throw invalid("CSV ต้องระบุ externalRef ทุกแถว");
    if (plan.existing && !sameRecord(plan, state)) throw conflict("เลขอ้างอิงเดียวกันใช้กับธุรกรรมคนละรายการ");
    if (!plan.existing && plan.blocked) throw invalid("นโยบายระงับรายการที่เกินโควตา");
    return plan;
  }
  function sameRecord(plan: Plan, state: Awaited<ReturnType<typeof transactionState>>) {
    const original = plan.existing!;
    const { row } = plan;
    const edge = state.data.edges.find((item) => item.transactionId === original.id);
    return original.documentHash === plan.hash && original.supplierId === row.supplierId
      && Number(original.weightKg) === row.weightKg && original.seasonId === row.seasonId
      && +original.occurredAt === +new Date(row.occurredAt) && original.sourcePlotId === (row.sourcePlotId ?? null)
      && original.counterpartyId === (row.counterpartyId ?? null) && original.vehicleId === (row.vehicleId ?? null)
      && (original.moisturePct === null ? undefined : Number(original.moisturePct)) === row.moisturePct
      && (!row.lotId || original.lotId === row.lotId)
      && (!row.sourceLotId || edge?.parentLotId === row.sourceLotId)
      && (!row.targetLotId || edge?.childLotId === row.targetLotId);
  }
  function errorAt(row: number, error: unknown): Result {
    if (error instanceof z.ZodError) return {
      row, status: "INVALID", error: error.issues.map((issue) => [issue.path.join("."), issue.message].join(" ")).join(", "),
    };
    if (error instanceof RequestError) return { row, status: "INVALID", error: error.message };
    throw error;
  }
  function summarize(results: Result[]) {
    return {
      total: results.length, valid: results.filter((row) => row.status === "VALID" || row.status === "INSERTED").length,
      invalid: results.filter((row) => row.status === "INVALID").length,
      warned: results.filter((row) => row.warnings?.length).length,
      skipped: results.filter((row) => row.status === "SKIPPED").length,
      errors: results.filter((row) => row.status === "INVALID"), preview: results.slice(0, 50),
    };
  }
  if (mode === "preview") {
    const state = await transactionState(db, actor);
    const now = new Date();
    const results = rows.map((entry): Result => {
      try {
        const plan = planRow(state, entry);
        if (plan.existing) return { row: entry.line, status: "SKIPPED", code: plan.existing.code };
        const { row } = plan;
        const id = "preview:" + entry.line;
        const ownLotId = plan.lot?.id ?? id;
        const weightKg = weightSql(grams(row.weightKg));
        advancePreview(state, plan, {
          id, organizationId: actor.organizationId, code: "row " + entry.line,
          status: plan.peer ? "SUSPECTED_DUPLICATE" : "ACTIVE", createdAt: now, updatedAt: now, createdBy: actor.id,
          provenance: "USER", occurredAt: new Date(row.occurredAt), weightKg, type: row.type,
          seasonId: row.seasonId, supplierId: row.supplierId, counterpartyId: row.counterpartyId ?? null,
          sourcePlotId: row.sourcePlotId ?? null, lotId: ownLotId, vehicleId: row.vehicleId ?? null,
          documentHash: plan.hash, documentNumber: row.documentNumber ?? null, externalRef: plan.ref ?? null,
          refTransactionId: null, moisturePct: row.moisturePct?.toString() ?? null, reason: null, duplicateDecision: null, approvedBy: null,
        });
        const source = row.type === "TRANSFER" ? plan.lot : plan.sourceLot;
        const target = row.type === "TRANSFER" ? plan.targetLot : plan.lot;
        if (source) state.data.edges.push({
          id, ...ownedBy(ctx), createdAt: now, updatedAt: now, transactionId: id,
          parentLotId: source.id, childLotId: target?.id ?? id, quantityKg: weightKg,
          kind: row.type === "INTAKE" ? "SPLIT" : source.holderId === (target?.holderId ?? row.counterpartyId) ? "MOVE" : "MERGE",
        });
        return { row: entry.line, status: "VALID", label: `${row.type} · ${row.externalRef} · ${row.weightKg} kg`, warnings: plan.warnings.map(({ transactionId, ...warning }) => ({
          ...warning, ...(transactionId && !transactionId.startsWith("preview:") ? { transactionId } : {}),
        })) };
      } catch (error) { return errorAt(entry.line, error); }
    });
    return summarize(results);
  }
  return mutate(db, ctx, transactionWriters, async (tx) => {
    const state = await transactionState(tx, actor);
    const results: Result[] = [];
    const ids: string[] = [];
    for (const entry of rows) {
      try {
        const plan = planRow(state, entry);
        if (plan.existing) {
          results.push({ row: entry.line, status: "SKIPPED", code: plan.existing.code });
          continue;
        }
        const { transaction, warnings } = await tx.transaction((savepoint) => insertTransaction(savepoint, ctx, state, plan));
        ids.push(transaction.id);
        results.push({ row: entry.line, status: "INSERTED", code: transaction.code, warnings });
      } catch (error) { results.push(errorAt(entry.line, error)); }
    }
    const result = { ...summarize(results), inserted: ids.length, transactionIds: ids };
    const [job] = await tx.insert(importJobs).values({
      ...ownedBy(ctx), kind: "TRANSACTION_CSV", state: "COMPLETED", sourceFile: filename, summary: result,
    }).returning();
    await audit(tx, ctx, "IMPORT_TRANSACTIONS", "import_jobs", job.id, result);
    if (ids.length) await refreshDetection(tx, ctx);
    return { jobId: job.id, ...result };
  });
}
