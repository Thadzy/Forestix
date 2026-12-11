export const navigation = [
  { slug: "", label: "ภาพรวม", hint: "Overview", body: "สรุปสถานะการตรวจสอบและการรับซื้อในแต่ละฤดูกาล" },
  { slug: "map", label: "แผนที่", hint: "Monitoring", body: "ติดตามขอบเขตแปลงและตำแหน่งที่ต้องตรวจสอบ" },
  { slug: "plots", label: "ทะเบียนแปลง", hint: "Plots", body: "ดูทะเบียนแปลง ผลวิเคราะห์ และผลการตรวจสอบ" },
  { slug: "cases", label: "เคสตรวจสอบ", hint: "Cases / Review / Anomaly", body: "ตรวจสอบเคสและบันทึกผลตรวจ" },
  { slug: "purchasing", label: "การรับซื้อ", hint: "Purchasing / Transactions / Quota / Traceability", body: "ดูรายการรับซื้อ โควตา และเส้นทางล็อต" },
  { slug: "data", label: "จัดการข้อมูล", hint: "Data Management", body: "จัดการทะเบียนข้อมูลและติดตามประวัติการนำเข้า" },
  { slug: "reports", label: "รายงาน", hint: "Reports & Audit", body: "ดูรายงานและประวัติรายการในระบบ" },
  { slug: "settings", label: "ตั้งค่า", hint: "Settings", body: "ดูนโยบายและการตั้งค่าขององค์กร" },
] as const;

// Keep links from existing callers canonical during the URL migration.
export const legacyPages: Readonly<Record<string, string>> = {
  "/anomalies": "/cases",
  "/review": "/cases",
  "/transactions": "/purchasing?tab=transactions",
  "/quota": "/purchasing?tab=quota",
  "/trace": "/purchasing?tab=trace",
};
