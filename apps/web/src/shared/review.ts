export const visitOutcomes = ["ENCROACHMENT", "NO_ENCROACHMENT", "INSUFFICIENT"] as const;
export type VisitOutcome = (typeof visitOutcomes)[number];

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
