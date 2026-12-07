import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { orgScope, type SessionUser } from "../auth/access";
import type { Transaction } from "../db/client";
import { anomalyCases, riskAssessments } from "../db/schema";
import { audit, missing, ownedBy, page, pageQuery, supplierNetwork, uuidQuery, visiblePlot, type Mutation, type Reader } from "../domain/context";
import { registry } from "../domain/data";
import type { Entities } from "../anomaly/detectors";
import type { assess } from "./engine";

async function latest(db: Reader, actor: SessionUser, seasonId?: string) {
  return db.selectDistinctOn([riskAssessments.plotId, riskAssessments.seasonId]).from(riskAssessments)
    .where(and(orgScope(riskAssessments.organizationId, actor), seasonId ? eq(riskAssessments.seasonId, seasonId) : undefined))
    .orderBy(riskAssessments.plotId, riskAssessments.seasonId, desc(riskAssessments.analyzedAt), desc(riskAssessments.createdAt), desc(riskAssessments.id));
}

export async function storeAssessments(tx: Transaction, ctx: Mutation, values: ReturnType<typeof assess>, seasonId?: string) {
  const key = (row: { plotId: string; seasonId: string | null }) => row.plotId + ":" + row.seasonId;
  const prior = new Map((await latest(tx, ctx.actor, seasonId)).map((row) => [key(row), row]));
  const signature = (row: Pick<typeof riskAssessments.$inferSelect, "level" | "score" | "reasons" | "rulesVersion">) => JSON.stringify([
    row.level, row.score, row.rulesVersion,
    row.reasons.map((reason) => [reason.code, reason.points, reason.message_th, reason.evidence_ref]),
  ]);
  const pending = values.filter((row) => {
    const previous = prior.get(key(row));
    return !previous || signature(previous) !== signature(row);
  });
  if (!pending.length) return 0;
  const inserted: string[] = [];
  for (let start = 0; start < pending.length; start += 500) {
    const rows = await tx.insert(riskAssessments).values(pending.slice(start, start + 500).map((row) => ({ ...ownedBy(ctx), ...row })))
      .returning();
    inserted.push(...rows.map(({ id }) => id));
  }
  await audit(tx, ctx, "ASSESS_RISK", "organizations", ctx.actor.organizationId, {
    assessmentIds: inserted, seasonId: seasonId ?? null,
  });
  return inserted.length;
}

export const riskQuery = pageQuery.extend(uuidQuery.shape).extend({
  plotId: z.uuid().optional(), level: z.enum(["LOW", "MEDIUM", "HIGH", "INSUFFICIENT_DATA"]).optional(),
});

export async function listRisk(db: Reader, actor: SessionUser, input: unknown) {
  const query = riskQuery.parse(input);
  const [rows, reg, network, open] = await Promise.all([
    latest(db, actor, query.seasonId), registry(db, actor), supplierNetwork(db, actor),
    db.select().from(anomalyCases).where(orgScope(anomalyCases.organizationId, actor)),
  ]);
  if (query.seasonId && !reg.seasons.some((row) => row.id === query.seasonId)) throw missing("ไม่พบฤดูกาล");
  const permitted = new Map(reg.plots.filter((plot) => visiblePlot(plot.farmer?.supplierId, network)).map((plot) => [plot.id, plot]));
  if (query.plotId && !permitted.has(query.plotId)) throw missing("ไม่พบแปลง");
  const selected = rows.filter((row) => permitted.has(row.plotId)
    && (!query.plotId || row.plotId === query.plotId) && (!query.level || row.level === query.level)
    && (!query.q || permitted.get(row.plotId)!.code.toLowerCase().includes(query.q.toLowerCase())));
  const items = selected.map((row) => ({
    ...row, rules_version: row.rulesVersion, plotCode: permitted.get(row.plotId)!.code, experimental: true,
    reasons: network ? row.reasons.map((reason) => ({ ...reason,
      evidence_ref: reason.evidence_ref.startsWith("quota:") || reason.evidence_ref.startsWith("model:") ? reason.evidence_ref : "plot:" + row.plotId,
    })) : row.reasons,
    openCaseIds: open.filter((item) => {
      const rel = item.relatedEntities as Entities;
      return (!item.seasonId || row.seasonId === item.seasonId)
        && ["NEW", "TRIAGED", "IN_INVESTIGATION"].includes(item.status)
        && (item.plotId === row.plotId || rel.plotIds?.includes(row.plotId))
        && (!network || !!rel.supplierIds?.length && rel.supplierIds.every((id) => network.has(id)));
    }).map(({ id }) => id),
  }));
  return page(items.sort((a, b) => b.score - a.score || a.plotCode.localeCompare(b.plotCode)), query);
}
