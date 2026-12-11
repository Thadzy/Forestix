import type { PlotGeometry } from "./domain";
import { legacyPages } from "./navigation";
export { dateTime } from "./dates";

export const statuses = {
  model: { GREEN: ["GREEN", "green"], AMBER: ["AMBER", "amber"], RED: ["RED", "red"], NO_RESULT: ["ข้อมูลไม่พอ", "insufficient"] },
  final: { VERIFIED_OK: ["ยืนยันแล้ว", "green"], PENDING: ["รอตรวจ", "amber"], NOT_ELIGIBLE: ["ไม่ผ่านการตรวจ", "red"], INSUFFICIENT_DATA: ["ข้อมูลไม่พอ", "insufficient"] },
  eligibility: { ELIGIBLE: ["รับซื้อได้", "green"], PENDING_REVIEW: ["ยังไม่ยืนยันสิทธิ์", "amber"], NOT_ELIGIBLE: ["ไม่มีสิทธิ์รับซื้อ", "red"], SUSPENDED: ["ระงับสิทธิ์", "red"] },
  risk: { LOW: ["ความเสี่ยงต่ำ · เขียว", "green"], MEDIUM: ["ความเสี่ยงปานกลาง · เหลือง", "amber"], HIGH: ["ความเสี่ยงสูง · แดง", "red"], CRITICAL: ["ความเสี่ยงวิกฤต · แดง", "red"], INSUFFICIENT_DATA: ["ข้อมูลไม่พอ", "insufficient"] },
  case: { NEW: ["เปิดใหม่", "amber"], TRIAGED: ["คัดกรองแล้ว", "amber"], IN_INVESTIGATION: ["กำลังตรวจสอบ", "amber"], AWAITING_CONFIRMATION: ["รอเจ้าหน้าที่อีกคนยืนยัน", "amber"], RESOLVED_FALSE_POSITIVE: ["ยืนยันว่าไม่ผิดปกติ", "green"], RESOLVED_CONFIRMED: ["ยืนยันความผิดปกติ", "red"], CLOSED: ["ปิดแล้ว", "insufficient"] },
  job: { COMPLETED: ["เสร็จแล้ว", "green"], QUEUED: ["รอวิเคราะห์", "amber"], PROCESSING: ["กำลังวิเคราะห์", "amber"], FAILED: ["วิเคราะห์ไม่สำเร็จ", "red"], CANCELLED: ["ยกเลิกแล้ว", "insufficient"] },
  txn: { ACTIVE: ["บันทึกแล้ว", "green"], CANCELLED: ["ยกเลิกแล้ว", "insufficient"], SUSPECTED_DUPLICATE: ["อาจซ้ำ", "amber"], DUPLICATE: ["ยืนยันรายการซ้ำ", "red"], REJECTED: ["ไม่รับรายการ", "red"], PENDING_APPROVAL: ["รออนุมัติ", "amber"] },
} as const;
export type StatusKind = keyof typeof statuses;
export type Tone = "green" | "amber" | "red" | "insufficient";
export type ColorMode = "model" | "risk" | "final";
export const colorModes: Record<ColorMode, string> = { model: "Model", risk: "Risk", final: "Final" };
export const statusFor = (kind: StatusKind, value?: string | null): readonly [string, Tone] =>
  (statuses[kind] as Record<string, readonly [string, Tone]>)[value ?? ""] ?? ["ข้อมูลไม่พอ", "insufficient"];

const districtNames: Record<string, string> = {
  "mueang nan": "เมืองน่าน", "mae charim": "แม่จริม", "ban luang": "บ้านหลวง", "na noi": "นาน้อย", pua: "ปัว",
  "tha wang pha": "ท่าวังผา", "wiang sa": "เวียงสา", "thung chang": "ทุ่งช้าง", "chiang klang": "เชียงกลาง",
  "na muen": "นาหมื่น", "santi suk": "สันติสุข", "bo kluea": "บ่อเกลือ", "song khwae": "สองแคว",
  "phu phiang": "ภูเพียง", "chaloem phra kiat": "เฉลิมพระเกียรติ",
};
export const outsideNanDistrict = "นอกพื้นที่นำร่อง";
export function districtLabel(district: string, outsideNan = false) {
  if (outsideNan) return outsideNanDistrict;
  const name = district.trim().toLowerCase().replaceAll("_", " ");
  return Object.hasOwn(districtNames, name) ? districtNames[name] : district;
}
export const outsideNanWarning = "อยู่นอกพื้นที่นำร่องจังหวัดน่าน";
export const provenanceLabels = { FORESTIX_TRAIN: "Forestix train", SYNTHETIC: "จำลอง", MOCK: "Mock model", USER: "นำเข้าโดยผู้ใช้" };

export function syntheticContactPhone(farmer?: { phone: string | null; provenance: string }) {
  const phone = farmer?.phone?.trim();
  return farmer?.provenance === "SYNTHETIC" && phone && !phone.startsWith("SYN-PHONE-") ? phone : null;
}

export type MapPlot = {
  id: string; code: string; district: string; areaRai: string; geometry: PlotGeometry; centroid: [number, number];
  farmer: { id: string; code: string; name: string } | null;
  modelStatus: string | null; finalVerifiedStatus: string; procurementEligibility: string; riskLevel: string | null;
  provenance: keyof typeof provenanceLabels;
};
export type MapOverlap = {
  geometry: PlotGeometry; squareMeters: number; percentA: number; percentB: number;
  a: string; b: string; codeA: string; codeB: string;
};

export const quantity = (v: string | number | null | undefined, digits = 1, fixed = false) =>
  v == null ? "–" : new Intl.NumberFormat("en", { minimumFractionDigits: fixed ? digits : 0, maximumFractionDigits: digits }).format(Number(v));
export const percent = (v?: number | null) => v == null ? "–" : quantity(v, 1, true) + "%";
const localDate = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Bangkok", dateStyle: "short", timeStyle: "short" });
export const day = (v?: Date | string | null) => v ? localDate.format(new Date(v)).slice(0, 10) : "—";
export const url = (path: string, params: Record<string, string | number | undefined | null> = {}) => {
  const destination = Object.hasOwn(legacyPages, path) ? legacyPages[path]
    : path.startsWith("/review/") ? path.replace("/review/", "/cases/") : path;
  const [pathname, query] = destination === path ? [path, undefined] : destination.split("?");
  const search = new URLSearchParams(query);
  for (const [key, value] of Object.entries(params)) if (value != null && value !== "") search.set(key, String(value));
  if (query) {
    // An old quota tab identifies a view within the new quota tab.
    if (path === "/quota" && (params.tab === "balance" || params.tab === "alerts")) search.set("view", params.tab);
    for (const [key, value] of new URLSearchParams(query)) search.set(key, value);
  }
  return pathname + (search.size ? "?" + search.toString() : "");
};
export function statusValue(plot: MapPlot, mode: ColorMode) {
  return mode === "model" ? plot.modelStatus ?? "NO_RESULT" : mode === "risk" ? plot.riskLevel ?? "INSUFFICIENT_DATA" : plot.finalVerifiedStatus;
}
