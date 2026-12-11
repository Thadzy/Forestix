export const uploadLimit = 4_000_000;
export const txnTypes = {
  PURCHASE: "รับซื้อ", TRANSFER: "โอน", INTAKE: "รับเข้าโรงงาน",
  CANCELLATION: "ยกเลิก", RETURN: "คืนสินค้า", ADJUSTMENT: "ปรับยอด",
} as const;

export const anomalyLabels: Record<string, string> = {
  DEFORESTATION_RISK: "เสี่ยงสูญเสียป่า", POLYGON_OVERLAP: "ขอบแปลงทับซ้อน",
  YIELD_MISMATCH: "ยอดขายเกินเพดาน", DUPLICATE_TRANSACTION: "ธุรกรรมอาจซ้ำ",
  MASS_BALANCE_VIOLATION: "จ่ายเกินสต็อก", MISSING_TRACEABILITY: "เส้นทางขาดหาย",
  INSUFFICIENT_DATA: "ข้อมูลไม่พอ", IDENTITY_GPS_ANOMALY: "อัตลักษณ์ / GPS",
  SALES_ON_INELIGIBLE_PLOT: "ขายจากแปลงไม่มีสิทธิ์", MODEL_REVIEW_REQUIRED: "ผลโมเดลรอตรวจ",
};

export const traceKinds = { LOT: "ล็อต", TRANSACTION: "ธุรกรรม", PLOT: "แปลง", INTAKE: "รับเข้าโรงงาน" } as const;
export const balanceLevels = { PLOT: "แปลง", SUPPLIER: "ผู้ถือสต็อก", LOT: "ล็อต", SEASON: "ฤดูกาล" } as const;
export const movements: Record<string, string> = { OPENING: "ยอดเปิด", IN: "รับเข้า", OUT: "จ่ายออก", LOSS: "สูญเสีย", ADJUSTMENT: "ปรับยอด" };

export type Option = { value: string; label: string };
export const optionsOf = (record: Record<string, string>): Option[] =>
  Object.entries(record).map(([value, label]) => ({ value, label }));

export const dataTabs = {
  farmers: "เกษตรกร", plots: "แปลง", suppliers: "ผู้ค้า", vehicles: "รถขนส่ง", seasons: "ฤดูกาล",
  transactions: "ธุรกรรม", lots: "ล็อต", intakes: "รับเข้าโรงงาน", imports: "ประวัติการนำเข้า",
} as const;
export type DataTab = keyof typeof dataTabs;

export const supplierTypes = { COLLECTOR: "จุดรับซื้อ", AGGREGATOR: "ผู้รวบรวม", SILO: "ไซโล", TRANSPORTER: "ผู้ขนส่ง", FACTORY: "โรงงาน" } as const;
export const csvColumns = {
  farmers: { required: ["code", "name"], optional: ["supplierId", "phone"] },
  suppliers: { required: ["code", "name", "type"], optional: ["parentSupplierId"] },
  vehicles: { required: ["code", "registration", "supplierId"], optional: [] },
  seasons: { required: ["code", "name", "startsOn", "endsOn"], optional: [] },
  lots: { required: ["code", "holderId", "seasonId"], optional: [] },
  transactions: {
    required: ["type", "seasonId", "supplierId", "occurredAt", "weightKg", "externalRef"],
    optional: ["counterpartyId", "sourcePlotId", "lotId", "sourceLotId", "targetLotId", "vehicleId", "documentNumber", "moisturePct"],
  },
} as const;

export const forestixColumns = ["plot_id", "district", "area_rai", "pure_pixels", "is_small_plot", "mod_a_class",
  "mod_a_conf", "mod_a_prob_forest", "break_date", "dndvi", "dnbr", "dvh", "trigger_sensor", "persistence_passed",
  "model_status", "max_yield_quota_kg", "evidence_svg"] as const;

export type ImportRow = {
  row: number; status?: string; code?: string; label?: string; district?: string; error?: string; warning?: string;
  warnings?: { code: string; message: string; kg?: number }[];
};
export type ImportSummary = {
  total: number; valid: number; invalid: number; skipped?: number; warned?: number; inserted?: number; jobId?: string;
  preview?: ImportRow[]; errors: ImportRow[]; outsideNan?: number;
  rowsDone?: number; chunkFailures?: { firstRow: number; lastRow: number }[]; finalizationFailed?: boolean;
};
