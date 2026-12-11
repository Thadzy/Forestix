import { randomUUID } from "node:crypto";
import { and, eq, inArray, lte, desc, sql } from "drizzle-orm";
import { z } from "zod";
import { anomalyTypes, caseTypes } from "../../shared/domain";
import { orgScope, requireDifferentConfirmer, type SessionUser } from "../auth/access";
import type { Database, Transaction } from "../db/client";
import { anomalyCases, caseDecisions, fieldVisits, investigations, plots, systemSettings } from "../db/schema";
import { audit, conflict, detectionRoles, missing, mutate, ownedBy, page, pageQuery, uuidQuery, type Mutation, type Reader } from "../domain/context";
import { commerce, registry, type TxnRow } from "../domain/data";
import { procurement, riskPolicy } from "../domain/policy";
import { matchesPlotDistrict } from "../geo/pilot";
import { assess } from "../risk/engine";
import { storeAssessments } from "../risk/service";
import { detect, findingKey, type Entities, type GpsSignal } from "./detectors";
import { detectTransactionChanges } from "./transaction-scope";

const gpsSchema = z.array(z.object({
  vehicleId: z.uuid(), transactionId: z.uuid(), longitude: z.number().min(-180).max(180),
  latitude: z.number().min(-90).max(90), district: z.string(),
  bounds: z.tuple([z.number(), z.number(), z.number(), z.number()]).refine(([a, b, c, d]) => a < c && b < d),
})).max(20_000);
export const openStatuses = ["NEW", "TRIAGED", "IN_INVESTIGATION"] as const;

export async function openPlotInvestigations(tx: Transaction, ctx: Mutation, plotIds: string[]) {
  if (!plotIds.length) return;
  // Acquire the plot lock even when already open so concurrent case closure sees the new case or is followed by this update.
  await tx.update(plots).set({
    investigationStatus: sql`case when ${inArray(plots.investigationStatus, ["NONE", "DECIDED", "CLOSED"])}
      then 'OPEN'::investigation_state else ${plots.investigationStatus} end`,
  }).where(and(orgScope(plots.organizationId, ctx.actor), inArray(plots.id, plotIds)));
}

export function legacyFinding(row: Pick<typeof anomalyCases.$inferSelect, "type" | "reasonCode">) {
  return row.type === "INSUFFICIENT_DATA" && row.reasonCode === "LOW_CONFIDENCE"
    || row.type === "YIELD_MISMATCH" && row.reasonCode === "SALES_ON_INELIGIBLE_PLOT";
}

export async function refreshDetection(tx: Transaction, ctx: Mutation, seasonId?: string, changes?: readonly TxnRow[]) {
  const { actor } = ctx;
  const [policy, rules, gpsSettings] = await Promise.all([
    procurement(tx, actor), riskPolicy(tx, actor),
    tx.select({ value: systemSettings.value }).from(systemSettings).where(and(
      orgScope(systemSettings.organizationId, actor), eq(systemSettings.key, "synthetic_vehicle_gps"),
      eq(systemSettings.provenance, "SYNTHETIC"), lte(systemSettings.effectiveAt, new Date()),
    )).orderBy(desc(systemSettings.version)).limit(1),
  ]);
  const gps = gpsSchema.parse(gpsSettings[0]?.value ?? []);
  const scoped = seasonId && changes;
  const { reg, data, matches } = scoped ? await detectTransactionChanges(tx, actor, seasonId, changes, policy, gps)
    : await loadFullDetection(tx, actor, policy, gps);
  if (seasonId && !reg.seasons.some(({ id }) => id === seasonId)) throw missing("ไม่พบฤดูกาล");
  const selected = matches.filter((row) => !seasonId || !row.seasonId || row.seasonId === seasonId);
  const keys = matches.map((row) => findingKey(row.type, row.subjects, row.seasonId));
  const prior = scoped && !keys.length ? [] : await tx.select().from(anomalyCases).where(and(
    orgScope(anomalyCases.organizationId, actor), scoped ? inArray(anomalyCases.dedupeKey, keys) : undefined,
  ));
  const superseded = prior.filter((row) => legacyFinding(row) && !row.dedupeKey.endsWith(":" + row.id));
  if (superseded.length) {
    const ids = superseded.map(({ id }) => id);
    await tx.update(anomalyCases).set({
      dedupeKey: sql`${anomalyCases.dedupeKey} || ':' || ${anomalyCases.id}::text`,
      status: sql`case when ${inArray(anomalyCases.status, openStatuses)} then 'CLOSED'::case_status else ${anomalyCases.status} end`,
      updatedAt: new Date(),
    }).where(and(orgScope(anomalyCases.organizationId, actor), inArray(anomalyCases.id, ids)));
    await audit(tx, ctx, "SUPERSEDE_LEGACY_ANOMALIES", "organizations", actor.organizationId, { caseIds: ids });
  }
  const known = new Map(prior.filter((row) => !legacyFinding(row)).map((row) => [row.dedupeKey, row]));
  const pending = selected.filter((row) => !known.has(findingKey(row.type, row.subjects, row.seasonId)));
  const detectedAt = new Date();
  const inserted: string[] = [];
  for (let start = 0; start < pending.length; start += 500) {
    const rows = await tx.insert(anomalyCases).values(pending.slice(start, start + 500).map((row) => {
      const id = randomUUID();
      const { subjects, synthetic, ...finding } = row;
      return {
        ...ownedBy(ctx), ...finding, id, code: "CASE-" + id, detectedAt,
        dedupeKey: findingKey(row.type, subjects, row.seasonId),
        provenance: synthetic ? "SYNTHETIC" as const : "USER" as const,
      };
    })).onConflictDoNothing({ target: [anomalyCases.organizationId, anomalyCases.dedupeKey] }).returning();
    inserted.push(...rows.map(({ id }) => id));
    await openPlotInvestigations(tx, ctx, [...new Set(rows.flatMap(({ plotId }) => plotId ? [plotId] : []))]);
  }
  if (inserted.length) await audit(tx, ctx, "DETECT_ANOMALIES", "organizations", actor.organizationId, {
    seasonId: seasonId ?? null, caseIds: inserted,
  });
  const riskFindings = matches.filter((row) =>
    known.get(findingKey(row.type, row.subjects, row.seasonId))?.status !== "RESOLVED_FALSE_POSITIVE");
  const riskWritten = await storeAssessments(tx, ctx, assess(reg, data, riskFindings, policy, rules, seasonId),
    seasonId, scoped ? reg.plots.map(({ id }) => id) : undefined);
  return { detected: selected.length, created: inserted.length, riskWritten };
}

async function loadFullDetection(tx: Transaction, actor: SessionUser, policy: Awaited<ReturnType<typeof procurement>>,
  gps: GpsSignal[]) {
  const [reg, data] = await Promise.all([registry(tx, actor), commerce(tx, actor)]);
  return { reg, data, matches: detect(reg, data, policy, gps) };
}

export function runDetection(db: Database, ctx: Mutation, input: unknown) {
  const { seasonId } = uuidQuery.parse(input);
  return mutate(db, ctx, detectionRoles, async (tx) => {
    const result = await refreshDetection(tx, ctx, seasonId);
    await audit(tx, ctx, "RUN_DETECTION", "organizations", ctx.actor.organizationId, { ...result, seasonId: seasonId ?? null });
    return result;
  });
}

export const anomalyQuery = pageQuery.extend(uuidQuery.shape).extend({
  id: z.uuid().optional(), type: z.enum(caseTypes).optional(), severity: z.enum(["LOW", "MEDIUM", "HIGH", "CRITICAL"]).optional(),
  status: z.enum(["NEW", "TRIAGED", "IN_INVESTIGATION", "RESOLVED_FALSE_POSITIVE", "RESOLVED_CONFIRMED", "CLOSED"]).optional(),
  district: z.string().trim().max(100).optional(), plotId: z.uuid().optional(),
});

export async function listAnomalies(db: Reader, actor: SessionUser, input: unknown) {
  const query = anomalyQuery.parse(input);
  const [rows, reg, review] = await Promise.all([
    db.select().from(anomalyCases).where(orgScope(anomalyCases.organizationId, actor)).orderBy(desc(anomalyCases.detectedAt), desc(anomalyCases.id)),
    registry(db, actor), db.select().from(investigations).where(orgScope(investigations.organizationId, actor)),
  ]);
  if (query.seasonId && !reg.seasons.some((row) => row.id === query.seasonId)) throw missing("ไม่พบฤดูกาล");
  const plots = new Map(reg.plots.map((plot) => [plot.id, plot]));
  const investigationsByCase = new Map(review.sort((a, b) => +a.createdAt - +b.createdAt).map((row) => [row.caseId, row.id]));
  const selected = rows.filter((row) => {
    const rel = row.relatedEntities as Entities;
    return (!query.id || row.id === query.id)
      && (query.id || query.status === "CLOSED" || !legacyFinding(row))
      && (!query.plotId || row.plotId === query.plotId || rel.plotIds?.includes(query.plotId))
      && (!query.seasonId || row.seasonId === query.seasonId || row.seasonId === null)
      && (!query.severity || row.severity === query.severity)
      && (!query.status || row.status === query.status)
      && (!query.district || rel.plotIds?.some((id) => {
        const plot = plots.get(id);
        return plot && matchesPlotDistrict(plot, query.district!);
      }))
      && (!query.q || [row.code, row.reasonCode, row.explanationTh].join(" ").toLowerCase().includes(query.q.toLowerCase()));
  });
  if (query.id && !selected.length) throw missing("ไม่พบรายการ Anomaly");
  const counts = Object.fromEntries(anomalyTypes.map((type) => [type, selected.filter((row) => row.type === type).length]));
  const visible = selected.filter((row) => query.type ? row.type === query.type : query.id || row.type !== "MODEL_REVIEW_REQUIRED").map((row) => ({
    ...row, investigationId: investigationsByCase.get(row.id) ?? null,
    plotCode: row.plotId ? plots.get(row.plotId)?.code ?? null : null,
    experimental: row.type === "IDENTITY_GPS_ANOMALY",
  }));
  return { ...page(visible, query), counts };
}

const resolution = z.object({
  status: z.enum(["TRIAGED", "IN_INVESTIGATION", "RESOLVED_FALSE_POSITIVE", "RESOLVED_CONFIRMED", "CLOSED"]),
  reason: z.string().trim().min(3).max(2000),
  confirm: z.boolean().default(false),
});

export function resolveAnomaly(db: Database, ctx: Mutation, id: unknown, input: unknown) {
  const caseId = z.uuid().parse(id);
  const payload = resolution.parse(input);
  return mutate(db, ctx, detectionRoles, async (tx) => {
    const where = and(orgScope(anomalyCases.organizationId, ctx.actor), eq(anomalyCases.id, caseId));
    const [row] = await tx.select().from(anomalyCases).where(where).for("update");
    if (!row) throw missing("ไม่พบรายการ Anomaly");
    if (row.status === payload.status) return row;
    const needsConfirmation = row.type === "DEFORESTATION_RISK" && payload.status === "RESOLVED_CONFIRMED";
    const pending = !!row.confirmationProposedBy && !row.confirmedBy;
    const open = openStatuses.some((status) => status === row.status);
    if (pending && open && !(needsConfirmation && payload.confirm)) {
      throw conflict("เคสนี้รอเจ้าหน้าที่อีกคนยืนยัน");
    }
    const [[decision], [visit]] = await Promise.all([
      tx.select({ id: caseDecisions.id }).from(caseDecisions).where(and(
        eq(caseDecisions.caseId, row.id), orgScope(caseDecisions.organizationId, ctx.actor))).limit(1),
      tx.select({ id: fieldVisits.id }).from(fieldVisits)
        .innerJoin(investigations, eq(investigations.id, fieldVisits.investigationId))
        .where(and(eq(investigations.caseId, row.id), orgScope(investigations.organizationId, ctx.actor),
          orgScope(fieldVisits.organizationId, ctx.actor))).limit(1),
    ]);
    if (row.assigneeId || decision || visit) throw conflict("จัดการเคสนี้ในคิวตรวจสอบ");
    const allowed: Partial<Record<typeof row.status, (typeof payload.status)[]>> = {
      NEW: ["TRIAGED", "IN_INVESTIGATION", "RESOLVED_FALSE_POSITIVE", "RESOLVED_CONFIRMED"],
      TRIAGED: ["IN_INVESTIGATION", "RESOLVED_FALSE_POSITIVE", "RESOLVED_CONFIRMED"],
      IN_INVESTIGATION: ["RESOLVED_FALSE_POSITIVE", "RESOLVED_CONFIRMED"],
      RESOLVED_FALSE_POSITIVE: ["CLOSED"], RESOLVED_CONFIRMED: ["CLOSED"],
    };
    if (!allowed[row.status]?.includes(payload.status)) throw conflict("เปลี่ยนสถานะจากขั้นตอนนี้ไม่ได้");
    if (payload.confirm && !needsConfirmation) throw conflict("รายการนี้ไม่มีผลรอยืนยัน");
    if (needsConfirmation && !payload.confirm) {
      const [proposal] = await tx.update(anomalyCases).set({
        confirmationProposedBy: ctx.actor.id, confirmationReason: payload.reason, updatedAt: new Date(),
      }).where(where).returning();
      await audit(tx, ctx, "PROPOSE_CASE_CONFIRMATION", "anomaly_cases", row.id, proposal, row);
      return proposal;
    }
    if (needsConfirmation) {
      if (!row.confirmationProposedBy) throw conflict("รายการนี้ไม่มีผลรอยืนยัน");
      requireDifferentConfirmer(ctx.actor, row.confirmationProposedBy);
    }
    if (payload.status === "IN_INVESTIGATION") {
      const [prior] = await tx.select({ id: investigations.id }).from(investigations)
        .where(and(orgScope(investigations.organizationId, ctx.actor), eq(investigations.caseId, row.id))).limit(1);
      if (!prior) {
        const [created] = await tx.insert(investigations).values({ ...ownedBy(ctx), caseId, status: "OPEN" }).returning();
        await audit(tx, ctx, "OPEN_INVESTIGATION", "investigations", created.id, created);
      }
    }
    const [updated] = await tx.update(anomalyCases).set({
      status: payload.status, confirmedBy: needsConfirmation ? ctx.actor.id : undefined, updatedAt: new Date(),
      confirmationProposedBy: pending && !open ? null : undefined,
      confirmationReason: pending && !open ? null : undefined,
    }).where(where).returning();
    await audit(tx, ctx, "RESOLVE_ANOMALY", "anomaly_cases", row.id, { ...updated, reason: payload.reason }, row);
    await refreshDetection(tx, ctx, row.seasonId ?? undefined);
    return updated;
  });
}
