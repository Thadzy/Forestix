export const landDocumentTypes = ["CHANOTE", "NS3K", "SPK401", "PBT5", "OTHER"] as const;
export const landDocumentStatuses = ["PENDING", "VERIFIED", "REJECTED"] as const;

export const landDocumentTypeLabels = {
  CHANOTE: "โฉนด", NS3K: "น.ส.3ก", SPK401: "ส.ป.ก.4-01", PBT5: "ภ.บ.ท.5", OTHER: "อื่นๆ",
} satisfies Record<(typeof landDocumentTypes)[number], string>;

export const landDocumentStatusLabels = {
  PENDING: "รอตรวจ", VERIFIED: "ยืนยันแล้ว", REJECTED: "ไม่ผ่าน",
} satisfies Record<(typeof landDocumentStatuses)[number], string>;
