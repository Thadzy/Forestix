import type { MultiPolygon, Polygon } from "geojson";

export const roleCodes = ["ADMIN", "OFFICER", "MONITOR", "FARMER"] as const;
export type Role = (typeof roleCodes)[number];
export const roleLabels: Record<Role, string> = {
  ADMIN: "ผู้ดูแลระบบ",
  OFFICER: "เจ้าหน้าที่ตรวจสอบ",
  MONITOR: "ผู้ติดตาม",
  FARMER: "เกษตรกร",
};

export const anomalyTypes = [
  "DEFORESTATION_RISK", "POLYGON_OVERLAP", "YIELD_MISMATCH", "DUPLICATE_TRANSACTION",
  "MASS_BALANCE_VIOLATION", "MISSING_TRACEABILITY", "INSUFFICIENT_DATA", "IDENTITY_GPS_ANOMALY",
  "SALES_ON_INELIGIBLE_PLOT",
] as const;
export const caseTypes = [...anomalyTypes, "MODEL_REVIEW_REQUIRED"] as const;

export const modelStatuses = ["GREEN", "AMBER", "RED"] as const;
export const adapterModes = ["MOCK", "OFFLINE", "LIVE"] as const;
export const jobStates = ["QUEUED", "PROCESSING", "COMPLETED", "FAILED", "CANCELLED"] as const;
export const analysisMaxAttempts = 3;
export type AdapterMode = (typeof adapterModes)[number];
export type JobState = (typeof jobStates)[number];
export type PlotGeometry = Polygon | MultiPolygon;

export const demoAccounts = [
  { role: "ADMIN", account: "admin", name: roleLabels.ADMIN },
  { role: "OFFICER", account: "officer1", name: roleLabels.OFFICER + " 1" },
  { role: "OFFICER", account: "officer2", name: roleLabels.OFFICER + " 2" },
  { role: "MONITOR", account: "monitor", name: roleLabels.MONITOR },
  { role: "FARMER", account: "farmer", name: "เกษตรกรสาธิต" },
] as const;

export const demoEmail = (account: string) => account + "@demo.woodsense.test";
