import { randomUUID } from "node:crypto";
import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { openStatuses } from "../anomaly/service";
import { orgScope } from "../auth/access";
import type { Database } from "../db/client";
import { anomalyCases } from "../db/schema";
import { audit, detectionRoles, missing, mutate, ownedBy, type Mutation } from "../domain/context";
import { registry } from "../domain/data";

export function requestPlotReview(db: Database, ctx: Mutation, input: unknown) {
  const { plotIds, seasonId, reason } = z.object({
    plotIds: z.array(z.uuid()).min(1).max(50), seasonId: z.uuid().optional(), reason: z.string().trim().min(3).max(1000),
  }).parse(input);
  return mutate(db, ctx, detectionRoles, async (tx) => {
    const reg = await registry(tx, ctx.actor);
    if (seasonId && !reg.seasons.some((row) => row.id === seasonId)) throw missing("ไม่พบฤดูกาล");
    const byId = new Map(reg.plots.map((row) => [row.id, row]));
    const selected = [...new Set(plotIds)].map((id) => {
      const plot = byId.get(id);
      if (!plot) throw missing("ไม่พบแปลง");
      return plot;
    });
    const open = await tx.select({ plotId: anomalyCases.plotId }).from(anomalyCases).where(and(
      orgScope(anomalyCases.organizationId, ctx.actor), eq(anomalyCases.type, "MODEL_REVIEW_REQUIRED"),
      inArray(anomalyCases.status, openStatuses), inArray(anomalyCases.plotId, plotIds),
    ));
    const already = new Set(open.map(({ plotId }) => plotId));
    const detectedAt = new Date();
    const values = selected.filter(({ id }) => !already.has(id)).map((plot) => {
      const id = randomUUID();
      return { ...ownedBy(ctx), id, code: "CASE-" + id, dedupeKey: "MANUAL_PLOT_REVIEW:" + id,
        type: "MODEL_REVIEW_REQUIRED" as const, severity: "MEDIUM" as const, reasonCode: "MANUAL_PLOT_REVIEW",
        explanationTh: reason, detectedAt, plotId: plot.id, seasonId,
        relatedEntities: { plotIds: [plot.id], supplierIds: plot.farmer?.supplierId ? [plot.farmer.supplierId] : [] },
        evidence: [{ kind: "PLOT", id: plot.id }],
      };
    });
    if (values.length) await tx.insert(anomalyCases).values(values);
    await audit(tx, ctx, "REQUEST_PLOT_REVIEW", "organizations", ctx.actor.organizationId,
      { plotIds: selected.map(({ id }) => id), caseIds: values.map(({ id }) => id), seasonId, reason });
    return { created: values.length, existing: already.size };
  });
}
