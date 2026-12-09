import { randomUUID } from "node:crypto";
import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { openPlotInvestigations, openStatuses } from "../anomaly/service";
import { orgScope } from "../auth/access";
import type { Database } from "../db/client";
import { anomalyCases } from "../db/schema";
import { audit, detectionRoles, missing, mutate, ownedBy, type Mutation } from "../domain/context";
import { registry } from "../domain/data";
import { procurement } from "../domain/policy";
import { imageryEvidence, imageryPair } from "../imagery/review-evidence";

export function requestPlotReview(db: Database, ctx: Mutation, input: unknown) {
  const { plotIds, seasonId, reason, imagery } = z.object({
    plotIds: z.array(z.uuid()).min(1).max(50), seasonId: z.uuid().optional(), reason: z.string().trim().min(3).max(1000),
    imagery: imageryPair.optional(),
  }).refine((body) => !body.imagery || body.plotIds.length === 1).parse(input);
  return mutate(db, ctx, detectionRoles, async (tx) => {
    const reg = await registry(tx, ctx.actor);
    if (seasonId && !reg.seasons.some((row) => row.id === seasonId)) throw missing("ไม่พบฤดูกาล");
    const byId = new Map(reg.plots.map((row) => [row.id, row]));
    const selected = [...new Set(plotIds)].map((id) => {
      const plot = byId.get(id);
      if (!plot) throw missing("ไม่พบแปลง");
      return plot;
    });
    const signal = imagery ? await imageryEvidence(tx, selected[0], imagery, (await procurement(tx, ctx.actor)).ndvi_drop_threshold) : undefined;
    const signalKey = signal ? "SENTINEL_2:" + signal.beforeId + ":" + signal.afterId : undefined;
    const open = await tx.select({ plotId: anomalyCases.plotId, id: anomalyCases.id }).from(anomalyCases).where(and(
      orgScope(anomalyCases.organizationId, ctx.actor), eq(anomalyCases.type, "MODEL_REVIEW_REQUIRED"),
      signalKey ? eq(anomalyCases.dedupeKey, signalKey) : inArray(anomalyCases.status, openStatuses), inArray(anomalyCases.plotId, plotIds),
    ));
    const already = new Set(open.map(({ plotId }) => plotId));
    const detectedAt = new Date();
    const values = selected.filter(({ id }) => !already.has(id)).map((plot) => {
      const id = randomUUID();
      return { ...ownedBy(ctx), id, code: "CASE-" + id, dedupeKey: signalKey ?? "MANUAL_PLOT_REVIEW:" + id,
        type: "MODEL_REVIEW_REQUIRED" as const, severity: "MEDIUM" as const, reasonCode: signal ? "SENTINEL_2_CHANGE" : "MANUAL_PLOT_REVIEW",
        explanationTh: reason, detectedAt, plotId: plot.id, seasonId,
        relatedEntities: { plotIds: [plot.id], supplierIds: plot.farmer?.supplierId ? [plot.farmer.supplierId] : [] },
        evidence: [{ kind: "PLOT", id: plot.id }, ...(signal ? [{ kind: "SENTINEL_2", ...signal }] : [])],
      };
    });
    if (values.length) {
      await tx.insert(anomalyCases).values(values);
      await openPlotInvestigations(tx, ctx, values.map(({ plotId }) => plotId));
    }
    for (const row of values) await audit(tx, ctx, "REQUEST_PLOT_REVIEW", "anomaly_cases", row.id, row);
    return { created: values.length, existing: already.size, caseIds: [...values, ...open].map(({ id }) => id) };
  });
}
