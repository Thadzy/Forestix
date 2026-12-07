import type { MultiPolygon, Polygon } from "geojson";

export const roleCodes = [
  "ADMIN", "COMPLIANCE_OFFICER", "REVIEWER", "FACTORY", "AGGREGATOR", "COLLECTOR", "VIEWER",
] as const;
export type Role = (typeof roleCodes)[number];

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

export const demoAccounts = roleCodes.map((role) => ({
  role,
  email: role.toLowerCase().replaceAll("_", "-") + "@demo.woodsense.test",
}));
