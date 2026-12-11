import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { orgScope } from "../auth/access";
import type { Transaction } from "../db/client";
import { yieldQuotas } from "../db/schema";
import { audit, grams, kg, missing, ownedBy, page, pageQuery, uuidQuery, weightSql, type Mutation, type Reader } from "../domain/context";
import { commerce, posted, registry, type Commerce, type RegistryPlot } from "../domain/data";
import { ensureProcurement, procurement } from "../domain/policy";
import type { SessionUser } from "../auth/access";

type Policy = Awaited<ReturnType<typeof procurement>>;
type Quota = typeof yieldQuotas.$inferSelect;

export const quotaQuery = pageQuery.extend(uuidQuery.shape).extend({
  plotId: z.uuid().optional(),
  eligibility: z.enum(["ELIGIBLE", "PENDING_REVIEW", "NOT_ELIGIBLE", "SUSPENDED"]).optional(),
  filter: z.literal("over").optional(),
});
export const pendingEligibilityLabel = "ยังไม่ยืนยันสิทธิ์";
export const awaitingTitleLabel = "รอเอกสารสิทธิ์";
export function salesEligibility(plot: Pick<RegistryPlot, "procurementEligibility" | "finalVerifiedStatus" | "model">) {
  const clearedRed = plot.procurementEligibility === "ELIGIBLE" && plot.finalVerifiedStatus === "VERIFIED_OK"
    && plot.model?.confirmedFalsePositive;
  if ((plot.model?.modelStatus === "RED" && !clearedRed) || plot.procurementEligibility === "NOT_ELIGIBLE"
    || plot.procurementEligibility === "SUSPENDED") return "INELIGIBLE";
  return plot.procurementEligibility === "PENDING_REVIEW" ? "PROVISIONAL" : "ELIGIBLE";
}
export const quotaStorage = (plot: Pick<RegistryPlot, "areaRai" | "procurementEligibility">, policy: Policy) => {
  const cap = grams(Number(plot.areaRai) * policy.yield_cap_kg_per_rai);
  return { cap, approved: plot.procurementEligibility === "ELIGIBLE" ? cap : 0 };
};

export function quotaSummary(plot: RegistryPlot, seasonId: string, policy: Policy, quota?: Quota, sales?: { sold: number; returned: number }) {
  const { cap, approved } = quotaStorage(plot, policy);
  const consumed = grams(quota?.consumedKg ?? 0);
  const saleStatus = salesEligibility(plot);
  return {
    plotId: plot.id, plotCode: plot.code, seasonId, eligibility: plot.procurementEligibility, areaRai: Number(plot.areaRai),
    capKg: kg(cap), approvedKg: kg(approved), consumedKg: kg(consumed),
    salesKg: kg(sales?.sold ?? consumed), returnsKg: kg(sales?.returned ?? 0),
    remainingKg: plot.procurementEligibility === "ELIGIBLE" ? kg(approved - consumed) : null,
    utilizationPct: approved > 0 ? consumed / approved * 100 : null,
    salesToCapPct: cap > 0 ? consumed / cap * 100 : null,
    overQuota: consumed > cap, ineligibleSales: consumed > 0 && saleStatus === "INELIGIBLE",
    provisionalSales: consumed > 0 && saleStatus === "PROVISIONAL",
    eligibilityLabel: plot.procurementEligibility === "PENDING_REVIEW"
      ? plot.reviewEligibility === "ELIGIBLE" ? awaitingTitleLabel : pendingEligibilityLabel : null,
    policyVersion: policy.version,
  };
}

export function purchaseVolumes(data: Commerce) {
  const groups = new Map<string, { sold: number; returned: number }>();
  const base = new Map(data.transactions.filter((row) => row.type === "PURCHASE").map((row) => [row.id, row]));
  for (const row of data.transactions) {
    const purchase = base.get(row.refTransactionId ?? row.id);
    if (!posted(row) || !purchase?.sourcePlotId) continue;
    const key = quotaKey(purchase.sourcePlotId, row.seasonId);
    const group = groups.get(key) ?? { sold: 0, returned: 0 };
    const quantity = grams(row.weightKg);
    if (row.type === "RETURN" || row.type === "CANCELLATION" || quantity < 0) group.returned += Math.abs(quantity);
    else group.sold += quantity;
    groups.set(key, group);
  }
  return groups;
}

export const quotaKey = (plotId: string, seasonId: string) => plotId + ":" + seasonId;

export async function listQuotas(db: Reader, actor: SessionUser, input: unknown) {
  const query = quotaQuery.parse(input);
  const [reg, data, policy] = await Promise.all([
    registry(db, actor), commerce(db, actor, query.seasonId), procurement(db, actor),
  ]);
  if (query.seasonId && !reg.seasons.some((season) => season.id === query.seasonId)) throw missing("ไม่พบฤดูกาล");
  const quotas = new Map(data.quotas.map((row) => [quotaKey(row.plotId, row.seasonId), row]));
  const volume = purchaseVolumes(data);
  const rows = reg.plots
    .filter((plot) => (!query.plotId || plot.id === query.plotId)
      && (!query.eligibility || plot.procurementEligibility === query.eligibility))
    .filter((plot) => !query.q || plot.code.toLowerCase().includes(query.q.toLowerCase()))
    .sort((a, b) => a.code.localeCompare(b.code))
    .flatMap((plot) => reg.seasons.filter((season) => !query.seasonId || season.id === query.seasonId).map((season) => {
      const key = quotaKey(plot.id, season.id);
      return quotaSummary(plot, season.id, policy, quotas.get(key), volume.get(key));
    }));
  if (query.plotId && !rows.length) throw missing("ไม่พบแปลงหรือฤดูกาล");
  const totals = rows.reduce((sum, row) => ({
    approvedKg: sum.approvedKg + row.approvedKg, salesKg: sum.salesKg + row.salesKg,
    returnsKg: sum.returnsKg + row.returnsKg, remainingKg: sum.remainingKg + (row.remainingKg ?? 0),
    overQuotaPlots: sum.overQuotaPlots + Number(row.overQuota),
    pendingEligibilityPlotSeasons: sum.pendingEligibilityPlotSeasons + Number(row.eligibility === "PENDING_REVIEW"),
  }), { approvedKg: 0, salesKg: 0, returnsKg: 0, remainingKg: 0, overQuotaPlots: 0, pendingEligibilityPlotSeasons: 0 });
  return { ...page(query.filter === "over" ? rows.filter((row) => row.overQuota) : rows, query), totals };
}

export async function lockQuota(tx: Transaction, ctx: Mutation, plot: Pick<RegistryPlot, "id" | "areaRai" | "procurementEligibility">, seasonId: string) {
  const policy = await ensureProcurement(tx, ctx);
  const { cap, approved } = quotaStorage(plot, policy);
  const [created] = await tx.insert(yieldQuotas).values({
    ...ownedBy(ctx), plotId: plot.id, seasonId, policyId: policy.id, quotaSourcePolicyVersion: policy.version,
    capKg: weightSql(cap), approvedQuotaKg: weightSql(approved),
  }).onConflictDoNothing({ target: [yieldQuotas.plotId, yieldQuotas.seasonId] }).returning();
  if (created) await audit(tx, ctx, "CREATE_QUOTA", "yield_quotas", created.id, created);
  const [row] = await tx.select().from(yieldQuotas).where(and(
    orgScope(yieldQuotas.organizationId, ctx.actor), eq(yieldQuotas.plotId, plot.id), eq(yieldQuotas.seasonId, seasonId),
  )).for("update");
  if (!row) throw missing("ไม่พบโควตา");
  return { row, policy, cap, approved, consumed: grams(row.consumedKg) };
}

export async function updateQuota(tx: Transaction, ctx: Mutation,
  { row, policy, cap, approved, consumed }: Awaited<ReturnType<typeof lockQuota>>, delta: number) {
  const [updated] = await tx.update(yieldQuotas).set({
    capKg: weightSql(cap), approvedQuotaKg: weightSql(approved), consumedKg: weightSql(Math.max(0, consumed + delta)),
    policyId: policy.id, quotaSourcePolicyVersion: policy.version, updatedAt: sql`now()`,
  }).where(and(eq(yieldQuotas.id, row.id), orgScope(yieldQuotas.organizationId, ctx.actor))).returning();
  await audit(tx, ctx, "UPDATE_QUOTA", "yield_quotas", row.id, updated, row);
  return updated;
}
