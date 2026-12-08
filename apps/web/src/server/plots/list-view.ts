import { z } from "zod";
import type { SessionUser } from "../auth/access";
import type { Reader } from "../domain/context";
import { plotDistrictLabel } from "../geo/pilot";
import { listQuotas } from "../quota/service";
import { allRows } from "./monitoring";
import { listPlots, plotQuery } from "./service";

const facets = plotQuery.pick({
  modelStatus: true, finalStatus: true, eligibility: true, riskLevel: true, district: true, provenance: true, q: true, farmerId: true,
});
const sortKeys = ["code", "farmer", "district", "areaRai", "modelStatus", "finalVerifiedStatus", "eligibility", "risk", "quota", "last", "provenance"] as const;
export type PlotSort = (typeof sortKeys)[number];
export const listPageSize = 50;
export function plotListParams(input: Record<string, unknown>) {
  const filters = Object.fromEntries(Object.entries(facets.shape).flatMap(([key, field]) => {
    const parsed = field.safeParse(key === "modelStatus" ? input[key] ?? input.model_status : input[key]);
    return parsed.success && parsed.data !== undefined && parsed.data !== "" ? [[key, parsed.data]] : [];
  }));
  const sort = z.enum(sortKeys).catch("code").parse(input.sort);
  const descending = input.dir === "desc";
  const number = z.coerce.number().int().min(1).max(2001).catch(1).parse(input.page);
  return { filters, sort, descending, number };
}

export async function plotsList(db: Reader, actor: SessionUser, params: ReturnType<typeof plotListParams>, seasonId?: string) {
  const [source, allQuotas, unfiltered] = await Promise.all([
    allRows((limit, offset) => listPlots(db, actor, { seasonId, ...params.filters, limit, offset })),
    seasonId ? allRows((limit, offset) => listQuotas(db, actor, { seasonId, limit, offset })) : [],
    Object.keys(params.filters).length ? allRows((limit, offset) => listPlots(db, actor, { seasonId, limit, offset })) : undefined,
  ]);
  const byPlot = new Map(allQuotas.map((quota) => [quota.plotId, quota]));
  const rows = source.map((row) => ({
    id: row.id, code: row.code, farmer: row.farmer?.name ?? null, district: plotDistrictLabel(row), areaRai: Number(row.areaRai),
    modelStatus: row.modelStatus ?? "NO_RESULT", finalVerifiedStatus: row.finalVerifiedStatus, eligibility: row.procurementEligibility,
    risk: row.risk?.level ?? null, riskTooltip: row.risk
      ? [row.risk.score + " คะแนน", row.risk.topReason ?? "ไม่พบปัจจัยที่เพิ่มคะแนน"].join(" · ") : null, quota: byPlot.get(row.id)?.utilizationPct ?? null, last: row.model?.analyzedAt.toISOString() ?? null,
    provenance: row.provenance, stale: row.stale,
  }));
  const collator = new Intl.Collator("th", { numeric: true });
  rows.sort((a, b) => {
    const x = a[params.sort], y = b[params.sort];
    if (x == null || y == null) return (Number(x == null) - Number(y == null)) || collator.compare(a.code, b.code);
    const order = typeof x === "number" && typeof y === "number" ? x - y : collator.compare(String(x), String(y));
    return order * (params.descending ? -1 : 1) || collator.compare(a.code, b.code);
  });
  const districts = [...new Set(unfiltered?.map(plotDistrictLabel) ?? rows.map(({ district }) => district))].sort();
  return { rows, districts };
}

export type PlotListRow = Awaited<ReturnType<typeof plotsList>>["rows"][number];
