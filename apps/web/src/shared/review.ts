import type { caseTypes } from "./domain";

export const landReviewTypes = ["MODEL_REVIEW_REQUIRED", "DEFORESTATION_RISK"] as const;
export const affectsPlotEligibility = (caseType: (typeof caseTypes)[number]) =>
  landReviewTypes.some((type) => type === caseType);

export function caseModelEvidence(evidence: unknown) {
  if (!Array.isArray(evidence)) return undefined;
  const entry = evidence.find((item) => item?.kind === "MODEL_RESULT");
  return entry ? { id: typeof entry.id === "string" ? entry.id : undefined } : undefined;
}

export const visitOutcomes = ["ENCROACHMENT", "NO_ENCROACHMENT", "INSUFFICIENT"] as const;
export type VisitOutcome = (typeof visitOutcomes)[number];

export function needsReviewConfirmation(outcome: VisitOutcome, eligibility?: string | null, redModel?: boolean) {
  return outcome === "ENCROACHMENT"
    || (outcome === "NO_ENCROACHMENT" && !!eligibility && (eligibility !== "ELIGIBLE" || redModel === true));
}

export const outcomeLabels: Record<VisitOutcome, string> = {
  ENCROACHMENT: "ยืนยันบุกรุก",
  NO_ENCROACHMENT: "ไม่พบการบุกรุก",
  INSUFFICIENT: "ข้อมูลไม่พอ",
};

export const photoTypes = ["image/jpeg", "image/png"] as const;
export const reviewStatuses = ["NEW", "TRIAGED", "IN_INVESTIGATION", "AWAITING_CONFIRMATION", "CLOSED"] as const;
export const reviewStatusLabels: Record<(typeof reviewStatuses)[number], string> = {
  NEW: "ใหม่", TRIAGED: "คัดกรองแล้ว", IN_INVESTIGATION: "กำลังตรวจสอบ",
  AWAITING_CONFIRMATION: "รอเจ้าหน้าที่อีกคนยืนยัน", CLOSED: "ปิดแล้ว",
};
export const riskColours = { LOW: "เขียว", MEDIUM: "เหลือง", HIGH: "แดง", INSUFFICIENT_DATA: "ข้อมูลไม่พอ" } as const;
export const reviewAgeDays = 7;

export const caseSeverityLabels = { CRITICAL: "วิกฤต", HIGH: "สูง", MEDIUM: "ปานกลาง", LOW: "ต่ำ" } as const;
