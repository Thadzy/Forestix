import Papa from "papaparse";
import { requireStaff } from "@/server/auth/access";
import { requestUser } from "@/server/auth/request";
import { database } from "@/server/db/client";
import { activeSeason } from "@/server/domain/season";
import { apiError } from "@/server/http";
import { plotsList, plotListParams } from "@/server/plots/list-view";
import { overviewData } from "@/server/plots/monitoring";

export async function GET(request: Request) {
  try {
    const actor = requireStaff(await requestUser());
    const db = database();
    const { season, view, ...filters } = Object.fromEntries(new URL(request.url).searchParams);
    const current = await activeSeason(db, actor, season);
    const isList = view === "plots";
    const rows = isList ? (await plotsList(db, actor, plotListParams(filters), current?.id)).rows.map(({ riskTooltip, ...row }) => {
      void riskTooltip;
      return row;
    }) :
      await overviewData(db, actor, current?.id).then((data) => {
        const quota = new Map(data.quotas.map((row) => [row.plotId, row]));
        return data.plots.map((row) => ({ season: current?.code, plotId: row.code, district: row.district, areaRai: row.areaRai,
          modelStatus: row.modelStatus ?? "NO_RESULT", finalStatus: row.finalVerifiedStatus, eligibility: row.procurementEligibility,
          risk: row.riskLevel, provenance: row.provenance, netKg: quota.get(row.id)?.consumedKg, capKg: quota.get(row.id)?.capKg,
          overCapKg: quota.has(row.id) ? Math.max(0, quota.get(row.id)!.consumedKg - quota.get(row.id)!.capKg) : null }));
      });
    return new Response("\uFEFF" + Papa.unparse<Record<string, unknown>>(rows, { escapeFormulae: true }), { headers: {
      "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": 'attachment; filename="' + (isList ? "woodsense-plots.csv" : "woodsense-overview.csv") + '"',
      "Cache-Control": "private, no-store",
    }});
  } catch (error) { return apiError(error); }
}
