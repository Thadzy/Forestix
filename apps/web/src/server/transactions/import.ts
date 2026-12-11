import Papa from "papaparse";
import { z } from "zod";
import { refreshDetection } from "../anomaly/service";
import { requireRole } from "../auth/access";
import type { Database } from "../db/client";
import { importJobs } from "../db/schema";
import type { TxnRow } from "../domain/data";
import { audit, conflict, grams, invalid, mutate, ownedBy, transactionWriters, weightSql, type Mutation } from "../domain/context";
import { RequestError } from "../http";
import { groupBy } from "../ledger/balance";
import { createSchema } from "./contracts";
import { advancePreview, assertCanInsertTransaction, insertTransaction, previewRow, transactionWriteState } from "./service";

const required = ["type", "seasonId", "supplierId", "occurredAt", "weightKg", "externalRef"];
const optional = ["counterpartyId", "sourcePlotId", "lotId", "sourceLotId", "targetLotId", "vehicleId", "documentNumber", "moisturePct"];
const chunkSize = 250;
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
  type State = Awaited<ReturnType<typeof transactionWriteState>>;
  type Plan = ReturnType<typeof previewRow>;
  type Result = { row: number; status: "VALID" | "INVALID" | "SKIPPED" | "INSERTED"; code?: string; label?: string; error?: string; warnings?: Plan["warnings"] };
  const actor = ctx.actor;
  const inputs = rows.map((entry) => createSchema.safeParse({ ...entry.fields, acknowledgeWarnings }));
  function planRow(state: State, entry: (typeof rows)[number], index: number) {
    if (entry.error) throw invalid(entry.error);
    if (intakeOnly && entry.fields?.type !== "INTAKE") throw invalid("ไฟล์รับเข้าโรงงานต้องใช้ประเภท INTAKE");
    const input = inputs[index];
    if (!input.success) throw input.error;
    const plan = previewRow(state, actor, input.data);
    if (!plan.ref) throw invalid("CSV ต้องระบุ externalRef ทุกแถว");
    if (plan.existing && !sameRecord(plan, state)) throw conflict("เลขอ้างอิงเดียวกันใช้กับธุรกรรมคนละรายการ");
    if (!plan.existing && plan.blocked) throw invalid("นโยบายระงับรายการที่เกินโควตา");
    return plan;
  }
  function sameRecord(plan: Plan, state: State) {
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
      total: rows.length, valid: results.filter((row) => row.status === "VALID" || row.status === "INSERTED").length,
      invalid: results.filter((row) => row.status === "INVALID").length,
      warned: results.filter((row) => row.warnings?.length).length,
      skipped: results.filter((row) => row.status === "SKIPPED").length,
      errors: results.filter((row) => row.status === "INVALID"), preview: results.slice(0, 50),
    };
  }
  const loadState = (reader: Parameters<typeof transactionWriteState>[0], start: number, end: number) =>
    transactionWriteState(reader, actor, inputs.slice(start, end).flatMap((input) => input.success ? [input.data] : []));
  if (mode === "preview") {
    const state = await loadState(db, 0, rows.length);
    const now = new Date();
    const results = rows.map((entry, index): Result => {
      try {
        const plan = planRow(state, entry, index);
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
  const results: Result[] = [];
  const ids: string[] = [];
  const changes: TxnRow[] = [];
  const chunkFailures: { firstRow: number; lastRow: number }[] = [];
  const commitChunk = (start: number, end: number, useSavepoints = false) => mutate(db, ctx, transactionWriters, async (tx) => {
    const state = await loadState(tx, start, end);
    const completed: Result[] = [];
    const inserted: string[] = [];
    const affected: TxnRow[] = [];
    for (let index = start; index < end; index++) {
      const entry = rows[index];
      let plan: Plan;
      try {
        plan = planRow(state, entry, index);
        if (plan.existing) {
          completed.push({ row: entry.line, status: "SKIPPED", code: plan.existing.code });
          affected.push(plan.existing);
          continue;
        }
        assertCanInsertTransaction(plan);
      } catch (error) {
        completed.push(errorAt(entry.line, error));
        continue;
      }
      try {
        const { transaction, warnings } = useSavepoints
          ? await tx.transaction((savepoint) => insertTransaction(savepoint, ctx, state, plan))
          : await insertTransaction(tx, ctx, state, plan);
        inserted.push(transaction.id);
        affected.push(transaction);
        completed.push({ row: entry.line, status: "INSERTED", code: transaction.code, warnings });
      } catch (error) {
        if (!useSavepoints) throw error;
        completed.push(errorAt(entry.line, error));
      }
    }
    return { completed, inserted, affected };
  });
  for (let start = 0; start < rows.length; start += chunkSize) {
    const end = Math.min(start + chunkSize, rows.length);
    try {
      const chunk = await commitChunk(start, end).catch((error: unknown) => {
        // A policy can become effective during a write. Once the chunk rolls back, isolate such row failures.
        if (error instanceof RequestError && (error.status === 409 || error.status === 422)) return commitChunk(start, end, true);
        throw error;
      });
      results.push(...chunk.completed);
      ids.push(...chunk.inserted);
      changes.push(...chunk.affected);
    } catch (error) {
      if (error instanceof RequestError && !results.length) throw error;
      chunkFailures.push({ firstRow: rows[start].line, lastRow: rows[end - 1].line });
      break;
    }
  }
  const result = { ...summarize(results), inserted: ids.length, transactionIds: ids, rowsDone: results.length, chunkFailures };
  // Finish only after the whole file was processed. A later backdated row can change an earlier lot finding.
  // Replays include matching existing rows so finalization can be retried even if everything was written.
  try {
    const jobId = await mutate(db, ctx, transactionWriters, async (tx) => {
      if (!chunkFailures.length) {
        for (const [seasonId, records] of groupBy(changes, (row) => row.seasonId)) {
          await refreshDetection(tx, ctx, seasonId, records);
        }
      }
      const [job] = await tx.insert(importJobs).values({
        ...ownedBy(ctx), kind: "TRANSACTION_CSV", state: chunkFailures.length ? "FAILED" : "COMPLETED", sourceFile: filename, summary: result,
      }).returning();
      await audit(tx, ctx, "IMPORT_TRANSACTIONS", "import_jobs", job.id, result);
      return job.id;
    });
    return { ...result, jobId, finalizationFailed: false };
  } catch {
    return { ...result, finalizationFailed: true };
  }
}
