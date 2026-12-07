import { desc } from "drizzle-orm";
import { z } from "zod";
import { csvColumns, dataTabs, type ImportRow } from "@/shared/operations";
import { orgScope, requireRole, settingsRoles, type SessionUser } from "../auth/access";
import type { Database, Transaction } from "../db/client";
import { cropSeasons, farmers, importJobs, supplierType, suppliers, vehicles } from "../db/schema";
import { audit, conflict, invalid, missing, mutate, ownedBy, page, pageQuery, permitsSupplierWrite, supplierNetwork,
  transactionWriters, uuidQuery, type Mutation, type Reader } from "./context";
import { commerce, registry, type Registry } from "./data";
import { csvRows } from "./ops-csv";
import { insertLot, listLots, listTransactions } from "../transactions/service";
import { importTransactions } from "../transactions/import";
import { listPlots } from "../plots/service";
import { RequestError } from "../http";

const keys = ["farmers", "suppliers", "vehicles", "seasons", "lots"] as const;
const entitySchema = z.enum(keys);
type Entity = z.infer<typeof entitySchema>;
const code = z.string().trim().min(1).max(100);
const name = z.string().trim().min(1).max(150);
const schemas = {
  farmers: z.strictObject({ code, name, supplierId: z.uuid().optional(), phone: z.string().trim().min(1).max(50).optional() }),
  suppliers: z.strictObject({ code, name, type: z.enum(supplierType.enumValues), parentSupplierId: z.uuid().optional() }),
  vehicles: z.strictObject({ code, registration: name, supplierId: z.uuid() }),
  seasons: z.strictObject({ code, name, startsOn: z.iso.date(), endsOn: z.iso.date() })
    .refine((row) => row.startsOn <= row.endsOn, "วันสิ้นสุดต้องอยู่หลังวันเริ่ม"),
  lots: z.strictObject({ code, holderId: z.uuid(), seasonId: z.uuid() }),
};

type RegistryRefs = Pick<Registry, "farmers" | "suppliers" | "vehicles" | "seasons">;
async function references(db: Reader, actor: SessionUser) {
  const [reg, data] = await Promise.all([registry(db, actor), commerce(db, actor)]);
  return { ...reg, lots: data.lots };
}
type Refs = Awaited<ReturnType<typeof references>>;
const entityRoles = (kind: Entity) => kind === "lots" ? transactionWriters : settingsRoles;

function prepare(kind: Entity, input: unknown, ref: Refs, ctx: Mutation, seen: Set<string>) {
  const row = schemas[kind].parse(input);
  const supplier = (id?: string) => {
    if (id && !ref.suppliers.some((item) => item.id === id)) throw missing("ไม่พบผู้ค้า");
  };
  if ("supplierId" in row) supplier(row.supplierId);
  if ("parentSupplierId" in row) supplier(row.parentSupplierId);
  if ("holderId" in row) {
    supplier(row.holderId);
    if (!permitsSupplierWrite(ctx.actor, row.holderId)) throw missing("ไม่พบผู้ค้าที่บันทึกได้");
    if (!ref.seasons.some(({ id }) => id === row.seasonId)) throw missing("ไม่พบฤดูกาล");
  }
  if (seen.has(row.code)) throw conflict("รหัสนี้มีอยู่แล้ว: " + row.code);
  seen.add(row.code);
  return row;
}

async function insert(tx: Transaction, ctx: Mutation, kind: Entity, row: ReturnType<typeof prepare>) {
  const base = ownedBy(ctx);
  if ("holderId" in row) return insertLot(tx, ctx, row.holderId, row.seasonId, row.code);
  const [created] = "type" in row ? await tx.insert(suppliers).values({ ...base, ...row }).returning()
    : "registration" in row ? await tx.insert(vehicles).values({ ...base, ...row }).returning()
      : "startsOn" in row ? await tx.insert(cropSeasons).values({ ...base, ...row }).returning()
        : await tx.insert(farmers).values({ ...base, ...row }).returning();
  await audit(tx, ctx, "CREATE_" + kind.toUpperCase(), kind === "seasons" ? "crop_seasons" : kind, created.id, created);
  return created;
}

export async function addDataEntity(db: Database, ctx: Mutation, raw: unknown, input: unknown) {
  const kind = entitySchema.parse(raw);
  return mutate(db, ctx, entityRoles(kind), async (tx) => {
    const ref = await references(tx, ctx.actor);
    return insert(tx, ctx, kind, prepare(kind, input, ref, ctx, new Set(ref[kind].map(({ code }) => code))));
  });
}

const payload = z.object({ filename: z.string().trim().min(1).max(255), csv: z.string().min(1), mode: z.enum(["preview", "commit"]) });

export async function importDataEntity(db: Database, ctx: Mutation, raw: unknown, input: unknown) {
  if (raw === "intakes") return importTransactions(db, ctx, input, true);
  const kind = entitySchema.parse(raw);
  const { filename, csv, mode } = payload.parse(input);
  const roles = entityRoles(kind);
  requireRole(ctx.actor, roles);
  const { required, optional } = csvColumns[kind];
  const entries = csvRows(csv, required, optional);
  async function plan(reader: Reader) {
    const ref = await references(reader, ctx.actor);
    const seen = new Set(ref[kind].map(({ code }) => code));
    const rows = entries.map((entry): ImportRow & { value?: ReturnType<typeof prepare> } => {
      try {
        if (entry.error) throw invalid(entry.error);
        const fields = Object.fromEntries(Object.entries(entry.fields ?? {}).filter(([, val]) => val !== ""));
        const value = prepare(kind, fields, ref, ctx, seen);
        return { row: entry.row, code: value.code, label: "name" in value ? value.name : "registration" in value ? value.registration : value.code, value };
      } catch (error) {
        if (error instanceof z.ZodError) return { row: entry.row, error: error.issues.map((issue) => issue.path.join(".") + " " + issue.message).join(" · ") };
        if (error instanceof RequestError) return { row: entry.row, error: error.message };
        throw error;
      }
    });
    const errors = rows.filter((row) => row.error).map(({ row, error }) => ({ row, error }));
    return { rows, result: { total: rows.length, valid: rows.length - errors.length, invalid: errors.length, errors } };
  }
  if (mode === "preview") {
    const { rows, result } = await plan(db);
    return { ...result, preview: rows.slice(0, 50).map(({ row, code, label, error }) => ({ row, code, label, error })) };
  }
  return mutate(db, ctx, roles, async (tx) => {
    const { rows, result } = await plan(tx);
    const imported = [];
    for (const { value } of rows) if (value) imported.push((await insert(tx, ctx, kind, value)).id);
    const summary = { ...result, inserted: imported.length };
    const [job] = await tx.insert(importJobs).values({ ...ownedBy(ctx), kind: kind.toUpperCase() + "_CSV",
      sourceFile: filename, state: "COMPLETED", summary }).returning();
    await audit(tx, ctx, "IMPORT_" + kind.toUpperCase(), "import_jobs", job.id, { ...summary, ids: imported });
    return { ...summary, jobId: job.id };
  });
}

export type DataRecord = {
  id: string; code: string; label: string; detail?: string | null; extra?: string | null; provenance: "USER" | "SYNTHETIC" | "FORESTIX_TRAIN" | "MOCK";
  hrefId?: string;
};
const tab = z.enum(Object.keys(dataTabs) as [keyof typeof dataTabs, ...(keyof typeof dataTabs)[]]);

export async function listDataEntities(db: Reader, actor: SessionUser, raw: unknown, input: unknown) {
  const kind = tab.parse(raw);
  const query = pageQuery.extend(uuidQuery.shape).extend({ id: z.uuid().optional() }).parse(input);
  if (kind === "plots") {
    const result = await listPlots(db, actor, query);
    return { ...result, items: result.items.map((row): DataRecord => ({
      id: row.id, code: row.code, label: row.district, detail: row.farmer?.name, extra: row.areaRai, provenance: row.provenance,
    })) };
  }
  if (kind === "transactions") {
    const result = await listTransactions(db, actor, query);
    return { ...result, items: result.items.map((row): DataRecord => ({
      id: row.id, code: row.code, label: row.type, detail: row.supplier?.name, extra: row.weightKg, provenance: row.provenance,
    })) };
  }
  const [reg, network] = await Promise.all([registry(db, actor), supplierNetwork(db, actor)]);
  const visible = (id: string | null) => !network || !!id && network.has(id);
  const supplierNames = new Map(reg.suppliers.map(({ id, name }) => [id, name]));
  const seasonNames = new Map(reg.seasons.map(({ id, name }) => [id, name]));
  const entities: Record<keyof RegistryRefs, () => DataRecord[]> = {
    farmers: () => reg.farmers.filter((row) => visible(row.supplierId)).map(({ id, code, name, provenance, supplierId }) =>
      ({ id, code, label: name, detail: supplierNames.get(supplierId ?? ""), provenance })),
    suppliers: () => reg.suppliers.filter((row) => visible(row.id)).map(({ id, code, name, provenance, type }) =>
      ({ id, code, label: name, detail: type, provenance })),
    vehicles: () => reg.vehicles.filter((row) => visible(row.supplierId)).map(({ id, code, registration, supplierId, provenance }) =>
      ({ id, code, label: registration, detail: supplierNames.get(supplierId), provenance })),
    seasons: () => reg.seasons.map(({ id, code, name, startsOn, endsOn, provenance }) =>
      ({ id, code, label: name, detail: startsOn, extra: endsOn, provenance })),
  };
  if (kind === "lots") {
    const result = await listLots(db, actor, query);
    return { ...result, items: result.items.map((row): DataRecord => ({
      id: row.id, code: row.code, label: supplierNames.get(row.holderId) ?? row.code, detail: seasonNames.get(row.seasonId), provenance: row.provenance,
    })) };
  }
  let rows: DataRecord[];
  if (kind === "intakes") {
    const data = await commerce(db, actor, query.seasonId);
    const txns = new Map(data.transactions.map((row) => [row.id, row]));
    const lots = new Map(data.lots.map((row) => [row.id, row.code]));
    rows = data.intakes.filter((row) => visible(row.factoryId)).map(({ id, transactionId, factoryId, lotId, weightKg, provenance }) =>
      ({ id, hrefId: transactionId, code: txns.get(transactionId)?.code ?? id, label: supplierNames.get(factoryId) ?? "", detail: lots.get(lotId), extra: weightKg, provenance }));
  } else if (kind === "imports") {
    const jobs = await db.select().from(importJobs).where(orgScope(importJobs.organizationId, actor)).orderBy(desc(importJobs.createdAt));
    rows = jobs.filter((row) => !network || row.createdBy === actor.id).map(({ id, sourceFile, kind, state, provenance, summary, createdAt }) => {
      const counts = summary as { inserted?: number; invalid?: number } | null;
      return { id, code: sourceFile, label: kind, detail: state + " · " + createdAt.toISOString().slice(0, 10),
        extra: counts ? `นำเข้า ${counts.inserted ?? 0} · ผิดพลาด ${counts.invalid ?? 0}` : null, provenance };
    });
  } else rows = entities[kind]();
  rows = rows.filter((row) => (!query.id || row.id === query.id)
    && (!query.q || [row.code, row.label, row.detail, row.id].join(" ").toLowerCase().includes(query.q.toLowerCase())));
  return page(kind === "imports" ? rows : rows.sort((a, b) => a.code.localeCompare(b.code)), query);
}
