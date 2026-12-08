import { and, desc, eq, gt, inArray, sql } from "drizzle-orm";
import { openStatuses, legacyFinding } from "../anomaly/service";
import { orgScope, type SessionUser } from "../auth/access";
import { anomalyCases, plots, riskAssessments } from "../db/schema";
import type { Reader } from "../domain/context";

export async function alertFeed(db: Reader, actor: SessionUser, since?: Date) {
  const asOf = new Date();
  const cutoff = since ?? new Date(+asOf - 7 * 24 * 60 * 60 * 1000);
  const currentRisk = db.selectDistinctOn([riskAssessments.plotId, riskAssessments.seasonId]).from(riskAssessments)
    .where(orgScope(riskAssessments.organizationId, actor))
    .orderBy(riskAssessments.plotId, riskAssessments.seasonId, desc(riskAssessments.analyzedAt), desc(riskAssessments.createdAt), desc(riskAssessments.id))
    .as("current_risk");
  const previousLevel = db.select({
    level: riskAssessments.level,
  }).from(riskAssessments).where(and(
    orgScope(riskAssessments.organizationId, actor),
    eq(riskAssessments.plotId, currentRisk.plotId),
    sql`${riskAssessments.seasonId} is not distinct from ${currentRisk.seasonId}`,
    sql`(${riskAssessments.analyzedAt}, ${riskAssessments.createdAt}, ${riskAssessments.id})
      < (${currentRisk.analyzedAt}, ${currentRisk.createdAt}, ${currentRisk.id})`,
  )).orderBy(desc(riskAssessments.analyzedAt), desc(riskAssessments.createdAt), desc(riskAssessments.id)).limit(1);
  const [cases, red] = await Promise.all([
    db.select({ id: anomalyCases.id, code: anomalyCases.code, type: anomalyCases.type, severity: anomalyCases.severity,
      reasonCode: anomalyCases.reasonCode, plotId: anomalyCases.plotId, plotCode: plots.code,
      seasonId: anomalyCases.seasonId, at: anomalyCases.detectedAt }).from(anomalyCases)
      .leftJoin(plots, and(eq(plots.id, anomalyCases.plotId), orgScope(plots.organizationId, actor)))
      // Returning users can receive a new risk alert linked to an older case.
      .where(and(orgScope(anomalyCases.organizationId, actor), inArray(anomalyCases.status, openStatuses),
        since ? undefined : gt(anomalyCases.detectedAt, cutoff)))
      .orderBy(desc(anomalyCases.detectedAt), desc(anomalyCases.id)),
    db.select({ plotId: currentRisk.plotId, seasonId: currentRisk.seasonId, at: currentRisk.analyzedAt })
      .from(currentRisk).where(and(eq(currentRisk.level, "HIGH"),
        since ? and(gt(currentRisk.analyzedAt, since), sql`(${previousLevel}) is distinct from 'HIGH'`) : undefined)),
  ]);
  const recent = (date: Date) => date <= asOf && date > cutoff;
  const eligible = cases.filter((row) => !legacyFinding(row) && row.at <= asOf);
  const anchors = new Map<string, typeof eligible[number]>();
  const alerts = new Map<string, { id: string; code: string; kind: "RED" | "SENTINEL"; plotCode: string | null; at: Date }>();
  const anchorKey = (plotId: string, seasonId: string | null) => plotId + ":" + (seasonId ?? "");

  for (const row of eligible) {
    const { id, code, plotCode, at } = row;
    const sentinel = row.reasonCode === "SENTINEL_2_CHANGE";
    if (row.plotId && !sentinel) {
      const key = anchorKey(row.plotId, row.seasonId);
      if (!anchors.has(key)) anchors.set(key, row);
    }
    if (recent(at) && (sentinel || row.severity === "HIGH" || row.severity === "CRITICAL")) {
      alerts.set(id, { id, code, plotCode, at, kind: sentinel ? "SENTINEL" : "RED" });
    }
  }
  for (const risk of red) {
    const row = anchors.get(anchorKey(risk.plotId, risk.seasonId)) ?? anchors.get(anchorKey(risk.plotId, null));
    if (row && recent(risk.at) && !alerts.has(row.id)) {
      const { id, code, plotCode } = row;
      alerts.set(id, { id, code, plotCode, at: risk.at, kind: "RED" });
    }
  }
  const items = [...alerts.values()].sort((a, b) => +b.at - +a.at || a.id.localeCompare(b.id));
  return { items: items.slice(0, 30), count: items.length, asOf: asOf.toISOString() };
}
