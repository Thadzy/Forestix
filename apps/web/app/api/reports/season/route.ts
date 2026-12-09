import { csvResponse } from "@/server/reports/csv";
import { seasonSummary } from "@/server/reports/service";

export function GET(request: Request) {
  return csvResponse("woodsense-season", [
    "season", "organization", "generated_at", "plots", "net_purchase_kg", "approved_quota_kg",
    "over_quota_plots", "pending_eligibility_plots", "open_cases", "open_plot_cases",
  ], async (db, actor) => {
    const report = await seasonSummary(db, actor, new URL(request.url).searchParams.get("season") ?? undefined);
    return [[report.season.code, report.org, report.generatedAt.toISOString(), ...Object.values(report.values)]];
  });
}
