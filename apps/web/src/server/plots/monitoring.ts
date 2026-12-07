import { and, desc, eq, inArray } from "drizzle-orm";
import type { MapPlot, MapOverlap } from "../../shared/monitoring";
import type { PlotGeometry } from "../../shared/domain";
import { listAnomalies, openStatuses } from "../anomaly/service";
import { orgScope, type SessionUser } from "../auth/access";
import { analysisJobs, auditLogs, users } from "../db/schema";
import { kg, supplierNetwork, type Reader } from "../domain/context";
import { commerce } from "../domain/data";
import { procurement } from "../domain/policy";
import { intersectsBounds, overlap, plotBounds } from "../geo/geometry";
import { listQuotas } from "../quota/service";
import { listRisk } from "../risk/service";
import { netWeights } from "../trace/engine";
import { listTransactions } from "../transactions/service";
import { listPlots, plotDetail } from "./service";

type PlotRow = Awaited<ReturnType<typeof listPlots>>["items"][number];
type ReadPage<T> = (limit: number, offset: number) => Promise<{ total: number; items: T[] }>;
export async function allRows<T>(read: ReadPage<T>) {
  const first = await read(500, 0);
  const pages = await Promise.all(Array.from({ length: Math.max(0, Math.ceil(first.total / 500) - 1) },
    (_, i) => read(500, (i + 1) * 500)));
  return [first, ...pages].flatMap(({ items }) => items);
}

export function plotCentroid(geometry: PlotGeometry): [number, number] {
  const polygons = geometry.type === "Polygon" ? [geometry.coordinates] : geometry.coordinates;
  let x = 0, y = 0, weight = 0;
  for (const polygon of polygons) {
    for (const [ringIndex, ring] of polygon.entries()) {
      const [x0, y0] = ring[0];
      let area = 0, cx = 0, cy = 0;
      for (let i = 1; i < ring.length; i++) {
        const [a, b] = [ring[i - 1][0] - x0, ring[i - 1][1] - y0];
        const [c, d] = [ring[i][0] - x0, ring[i][1] - y0];
        const cross = a * d - c * b;
        area += cross;
        cx += (a + c) * cross;
        cy += (b + d) * cross;
      }
      if (!area) continue;
      const signedWeight = Math.abs(area) * (ringIndex ? -1 : 1);
      x += (x0 + cx / (3 * area)) * signedWeight;
      y += (y0 + cy / (3 * area)) * signedWeight;
      weight += signedWeight;
    }
  }
  if (weight > 0) return [x / weight, y / weight];
  const { minLng, minLat, maxLng, maxLat } = plotBounds(geometry);
  return [(minLng + maxLng) / 2, (minLat + maxLat) / 2];
}

export function mapPlot(row: PlotRow): MapPlot {
  const { id, code, district, areaRai, geometry, farmer, modelStatus, finalVerifiedStatus, procurementEligibility, risk, provenance } = row;
  return { id, code, district, areaRai, geometry, farmer, modelStatus, finalVerifiedStatus, procurementEligibility,
    riskLevel: risk?.level ?? null, provenance, centroid: plotCentroid(geometry) };
}

export function overlapLayer(plots: MapPlot[]): MapOverlap[] {
  const bounds = plots.map((plot) => plotBounds(plot.geometry));
  return plots.flatMap((a, i) => plots.slice(i + 1).flatMap((b, j) => {
    if (!intersectsBounds(bounds[i], bounds[i + j + 1])) return [];
    const hit = overlap(a.geometry, b.geometry);
    return hit ? [{ ...hit, a: a.id, b: b.id, codeA: a.code, codeB: b.code }] : [];
  }));
}

export async function plotPanel(db: Reader, actor: SessionUser, id: string, seasonId?: string) {
  const detail = await plotDetail(db, actor, id, { seasonId });
  const [quota, [job], policy] = await Promise.all([
    seasonId ? listQuotas(db, actor, { seasonId, plotId: id, limit: 1 }).then(({ items }) => items[0]) : undefined,
    db.select({ id: analysisJobs.id, state: analysisJobs.state, attempt: analysisJobs.attempt, createdAt: analysisJobs.createdAt,
      completedAt: analysisJobs.completedAt, outcome: analysisJobs.outcome }).from(analysisJobs)
      .where(and(orgScope(analysisJobs.organizationId, actor), eq(analysisJobs.plotId, id)))
      .orderBy(desc(analysisJobs.createdAt), desc(analysisJobs.id)).limit(1),
    procurement(db, actor),
  ]);
  return { ...detail, quota, job, cutoffDate: policy.cutoff_date };
}

export async function detailedPlot(db: Reader, actor: SessionUser, id: string, seasonId?: string) {
  const panel = await plotPanel(db, actor, id, seasonId);
  const [neighbours, risk, transactions, cases, review, actors] = await Promise.all([
    nearbyPlots(db, actor, panel.plot, seasonId),
    listRisk(db, actor, { seasonId, plotId: id, limit: 1 }),
    listTransactions(db, actor, { seasonId, plotId: id, limit: 10 }),
    listAnomalies(db, actor, { seasonId, plotId: id, limit: 10 }),
    listAnomalies(db, actor, { seasonId, plotId: id, type: "MODEL_REVIEW_REQUIRED", limit: 10 }),
    actorNames(db, actor, [...panel.history.map((row) => row.changedBy), ...panel.decisions.flatMap((row) => [row.decidedBy, row.approvedBy])]),
  ]);
  return { ...panel, neighbours, assessment: risk.items[0], transactions, cases, review, actors };
}

async function nearbyPlots(db: Reader, actor: SessionUser, plot: PlotRow, seasonId?: string) {
  const { minLng, minLat, maxLng, maxLat } = plotBounds(plot.geometry);
  const pad = Math.max(maxLng - minLng, maxLat - minLat, .005);
  const bbox = [minLng - pad, minLat - pad, maxLng + pad, maxLat + pad].join(",");
  return (await allRows((limit, offset) => listPlots(db, actor, { seasonId, bbox, limit, offset }))).map(mapPlot);
}

async function actorNames(db: Reader, actor: SessionUser, ids: (string | null)[]) {
  const unique = [...new Set(ids.filter((id): id is string => !!id))];
  if (!unique.length) return {} as Record<string, string>;
  const rows = await db.select({ id: users.id, name: users.name }).from(users)
    .where(and(orgScope(users.organizationId, actor), inArray(users.id, unique)));
  return Object.fromEntries(rows.map(({ id, name }) => [id, name]));
}

const severityRank: Record<string, number> = { CRITICAL: 4, HIGH: 3, MEDIUM: 2, LOW: 1 };
export async function overviewData(db: Reader, actor: SessionUser, seasonId?: string) {
  const [plots, quotas, anomalies, review, network, activityCommerce] = await Promise.all([
    allRows((limit, offset) => listPlots(db, actor, { seasonId, limit, offset })),
    seasonId ? allRows((limit, offset) => listQuotas(db, actor, { seasonId, limit, offset })) : [],
    allRows((limit, offset) => listAnomalies(db, actor, { seasonId, limit, offset })),
    allRows((limit, offset) => listAnomalies(db, actor, { seasonId, type: "MODEL_REVIEW_REQUIRED", limit, offset })),
    supplierNetwork(db, actor),
    seasonId ? commerce(db, actor, seasonId) : undefined,
  ]);
  const weights = activityCommerce ? netWeights(activityCommerce) : new Map<string, number>();
  const receivedKg = kg((activityCommerce?.transactions ?? []).reduce((sum, row) =>
    row.type === "PURCHASE" && (!network || network.has(row.supplierId)) ? sum + (weights.get(row.id) ?? 0) : sum, 0));
  const open = new Set<string>(openStatuses);
  const priority = anomalies.filter((row) => open.has(row.status))
    .sort((a, b) => severityRank[b.severity] - severityRank[a.severity] || +a.detectedAt - +b.detectedAt).slice(0, 10);
  const auditScope = network ? and(eq(auditLogs.entity, "plots"), inArray(auditLogs.entityId, plots.map(({ id }) => id))) : undefined;
  const activity = await db.select({
    id: auditLogs.id, entity: auditLogs.entity, entityId: auditLogs.entityId, action: auditLogs.action, at: auditLogs.at, actorId: auditLogs.actorId,
  }).from(auditLogs).where(and(orgScope(auditLogs.organizationId, actor), auditScope))
    .orderBy(desc(auditLogs.at), desc(auditLogs.id)).limit(15);
  const names = await actorNames(db, actor, [...priority.map((row) => row.assigneeId), ...activity.map((row) => row.actorId)]);
  return { plots: plots.map(mapPlot), quotas, receivedKg, anomalies: anomalies.length, priority, review: review.filter((row) => open.has(row.status)).length, activity, names };
}
