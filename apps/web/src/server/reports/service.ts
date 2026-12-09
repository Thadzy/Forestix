import { and, count, desc, eq, gte, lt } from "drizzle-orm";
import { z } from "zod";
import { canReadForestixRef, orgScope, type SessionUser } from "../auth/access";
import { auditLogs, organizations, users } from "../db/schema";
import { missing, pageQuery, type Reader } from "../domain/context";
import { activeSeason } from "../domain/season";
import { adapterModeSchema, importErrorCodes, predictionSchema } from "../forestix/contracts";
import { listQuotas } from "../quota/service";
import { overviewData } from "../plots/monitoring";
import { reviewCaseCounts } from "../review/read";

export const auditQuery = pageQuery.extend({
  actor: z.uuid().optional(), action: z.string().max(100).optional(), entity: z.string().max(100).optional(),
  entityId: z.uuid().optional(), from: z.iso.date().optional(), to: z.iso.date().optional(),
  limit: pageQuery.shape.limit.default(50),
});

function endOfDay(date: string) {
  return new Date(+new Date(date + "T00:00:00+07:00") + 86_400_000);
}

const forestixAuditPayloads = new Map<string, z.ZodType>([
  ["IMPORT_FORESTIX", z.object({
    total: z.number(), valid: z.number(), invalid: z.number(), warned: z.number(), inserted: z.number(),
    errors: z.array(z.object({ row: z.number().int().positive(), code: z.enum(importErrorCodes).optional() })),
  }).partial()],
  ["IMPORT_FORESTIX_SVG", z.object({ plotId: z.uuid() })],
  ["MODEL_RESULT_APPENDED", z.object({
    jobId: z.uuid(), plotId: z.uuid(), modelStatus: predictionSchema.shape.model_status, adapterMode: adapterModeSchema,
  }).partial()],
]);

export async function auditTrail(db: Reader, actor: SessionUser, input: unknown, exportAll = false) {
  const query = auditQuery.parse(input);
  const where = and(orgScope(auditLogs.organizationId, actor),
    query.actor ? eq(auditLogs.actorId, query.actor) : undefined,
    query.action ? eq(auditLogs.action, query.action) : undefined,
    query.entity ? eq(auditLogs.entity, query.entity) : undefined,
    query.entityId ? eq(auditLogs.entityId, query.entityId) : undefined,
    query.from ? gte(auditLogs.at, new Date(query.from + "T00:00:00+07:00")) : undefined,
    query.to ? lt(auditLogs.at, endOfDay(query.to)) : undefined,
  );
  const rows = db.select({ id: auditLogs.id, at: auditLogs.at, actor: users.name, roles: auditLogs.actorRoles,
    action: auditLogs.action, entity: auditLogs.entity, entityId: auditLogs.entityId,
    before: auditLogs.before, after: auditLogs.after }).from(auditLogs)
    .leftJoin(users, and(eq(users.id, auditLogs.actorId), orgScope(users.organizationId, actor)))
    .where(where).orderBy(desc(auditLogs.at), desc(auditLogs.id));
  const [items, [total]] = await Promise.all([
    exportAll ? rows : rows.limit(query.limit).offset(query.offset),
    db.select({ count: count() }).from(auditLogs).where(where),
  ]);
  const visible = canReadForestixRef(actor) ? items : items.map((row) => {
    const schema = forestixAuditPayloads.get(row.action);
    if (!schema) return row;
    return { ...row, before: schema.safeParse(row.before).data ?? null, after: schema.safeParse(row.after).data ?? null };
  });
  return { items: visible, total: total.count, offset: query.offset, limit: query.limit };
}

export function auditOptions(db: Reader, actor: SessionUser) {
  return db.selectDistinct({ action: auditLogs.action, entity: auditLogs.entity }).from(auditLogs)
    .where(orgScope(auditLogs.organizationId, actor)).orderBy(auditLogs.action, auditLogs.entity);
}

export const summaryFields = {
  plots: "แปลงทั้งหมด", receivedKg: "ยอดรับซื้อสุทธิ (kg)", approvedKg: "โควตาอนุมัติ (kg)",
  overQuotaPlots: "แปลงขายเกินเพดาน", pendingEligibilityPlotSeasons: "แปลงรอยืนยันสิทธิ์",
  openCases: "เคสเปิดในฤดูกาล", openPlotCases: "เคสเปิดระดับแปลง (ไม่ระบุฤดูกาล)",
} as const;

export async function seasonSummary(db: Reader, actor: SessionUser, code: string | undefined) {
  const season = await activeSeason(db, actor, code);
  if (!season || (code && season.code !== code)) throw missing("ไม่พบฤดูกาล");
  const [summary, quotas, cases, [org]] = await Promise.all([
    overviewData(db, actor, season.id),
    listQuotas(db, actor, { seasonId: season.id, limit: 1 }),
    reviewCaseCounts(db, actor, season.id),
    db.select({ name: organizations.name }).from(organizations).where(eq(organizations.id, actor.organizationId)),
  ]);
  return { season, org: org.name, generatedAt: new Date(), values: {
    plots: summary.plots.length, receivedKg: summary.receivedKg, approvedKg: quotas.totals.approvedKg,
    overQuotaPlots: quotas.totals.overQuotaPlots, pendingEligibilityPlotSeasons: quotas.totals.pendingEligibilityPlotSeasons,
    ...cases,
  } };
}
