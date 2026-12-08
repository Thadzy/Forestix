import type { modelStatuses } from "../../shared/domain";
import type { VisitOutcome } from "../../shared/review";

export function feedbackLabel(model: (typeof modelStatuses)[number] | null | undefined, outcome: VisitOutcome) {
  if (!model || outcome === "INSUFFICIENT") return null;
  const predicted = model !== "GREEN";
  const observed = outcome === "ENCROACHMENT";
  if (observed) return predicted ? "TP" : "FN";
  return predicted ? "FP" : "TN";
}
