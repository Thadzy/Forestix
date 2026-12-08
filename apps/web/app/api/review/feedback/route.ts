import { operatorRoles } from "@/server/auth/access";
import { csvResponse } from "@/server/reports/csv";
import { modelFeedback } from "@/server/review/read";

export function GET() {
  return csvResponse("woodsense-model-feedback", [
    "case_code", "plot_code", "forestix_ref", "model_status", "model_mode", "model_version", "officer_outcome", "label",
    "case_detected_at", "model_analyzed_at", "visited_on", "decided_at", "closed_at", "imagery_before", "imagery_after",
  ], async (db, actor) => (await modelFeedback(db, actor)).map((row) => [
    row.caseId, row.plotCode, row.forestixRef, row.modelStatus, row.modelMode, row.modelVersion, row.outcome, row.label,
    row.caseDetectedAt.toISOString(), row.modelAnalyzedAt.toISOString(), row.visitedOn, row.decidedAt.toISOString(),
    row.closedAt?.toISOString(), row.imageryBefore, row.imageryAfter,
  ]), operatorRoles);
}
