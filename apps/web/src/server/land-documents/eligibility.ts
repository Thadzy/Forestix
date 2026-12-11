import { and, eq, exists } from "drizzle-orm";
import { orgScope } from "../auth/access";
import type { Transaction } from "../db/client";
import { landDocuments, plots, yieldQuotas } from "../db/schema";
import { audit, missing, type Mutation } from "../domain/context";
import { lockQuota, updateQuota } from "../quota/service";

type Eligibility = typeof plots.$inferSelect.procurementEligibility;

export const awaitingTitleReason = "ยังไม่มีเอกสารสิทธิ์ที่ยืนยันแล้ว";

/** A plot cleared by field review still waits until one land document is verified. */
export function effectiveEligibility(review: Eligibility, hasVerifiedTitle: boolean): Eligibility {
  return review === "ELIGIBLE" && !hasVerifiedTitle ? "PENDING_REVIEW" : review;
}

export function eligibilityReason(plot: { procurementEligibility: Eligibility; reviewEligibility: Eligibility }) {
  return plot.procurementEligibility === "PENDING_REVIEW" && plot.reviewEligibility === "ELIGIBLE" ? awaitingTitleReason : null;
}

export async function hasVerifiedTitle(tx: Transaction, ctx: Mutation, plotId: string) {
  const [row] = await tx.select({
    verified: exists(tx.select({ id: landDocuments.id }).from(landDocuments).where(and(
      eq(landDocuments.plotId, plotId), orgScope(landDocuments.organizationId, ctx.actor), eq(landDocuments.status, "VERIFIED"),
    ))),
  }).from(plots).where(and(eq(plots.id, plotId), orgScope(plots.organizationId, ctx.actor)));
  return !!row?.verified;
}

/** Re-applies the land-title rule to a plot's stored eligibility and its quotas. Call inside the mutation. */
export async function syncPlotEligibility(tx: Transaction, ctx: Mutation, plotId: string, cause: Record<string, unknown>) {
  const scope = and(eq(plots.id, plotId), orgScope(plots.organizationId, ctx.actor));
  const [plot] = await tx.select().from(plots).where(scope).for("update");
  if (!plot) throw missing("ไม่พบแปลง");
  const next = effectiveEligibility(plot.reviewEligibility, await hasVerifiedTitle(tx, ctx, plotId));
  if (next === plot.procurementEligibility) return plot;
  const [updated] = await tx.update(plots).set({ procurementEligibility: next, updatedAt: new Date() }).where(scope).returning();
  await audit(tx, ctx, "UPDATE_PLOT_ELIGIBILITY", "plots", plotId,
    { ...cause, eligibility: next, reason: eligibilityReason(updated) }, { eligibility: plot.procurementEligibility });
  const quotas = await tx.select({ seasonId: yieldQuotas.seasonId }).from(yieldQuotas)
    .where(and(eq(yieldQuotas.plotId, plotId), orgScope(yieldQuotas.organizationId, ctx.actor)));
  for (const { seasonId } of quotas) await updateQuota(tx, ctx, await lockQuota(tx, ctx, updated, seasonId), 0);
  return updated;
}
