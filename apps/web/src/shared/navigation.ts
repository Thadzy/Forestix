export const navigation = [
  { slug: "", label: "ภาพรวม", hint: "Overview", body: "สรุปสถานะการตรวจสอบและการรับซื้อในแต่ละฤดูกาล" },
  { slug: "map", label: "แผนที่ติดตาม", hint: "Monitoring", body: "ติดตามขอบเขตแปลงและตำแหน่งที่ต้องตรวจสอบ" },
  { slug: "plots", label: "ตรวจสอบแปลง", hint: "Plots", body: "ดูทะเบียนแปลง ผลวิเคราะห์ และผลการตรวจสอบ" },
  { slug: "transactions", label: "ธุรกรรม", hint: "Transactions", body: "ดูรายการรับซื้อ โอนย้าย และรับเข้าโรงงาน" },
  { slug: "quota", label: "โควตา & Mass Balance", hint: "Quota & Mass Balance", body: "ติดตามโควตารับซื้อและยอดคงเหลือรายล็อต" },
  { slug: "trace", label: "Traceability", hint: "Traceability", body: "ติดตามเส้นทางของล็อตจากแปลงถึงโรงงาน" },
  { slug: "anomalies", label: "ศูนย์ Anomaly", hint: "Anomaly Center", body: "ดูรายการความผิดปกติและเหตุผลที่ส่งตรวจ" },
  { slug: "review", label: "คิวตรวจสอบ", hint: "Review", body: "ติดตามเคสที่ต้องตรวจสอบและบันทึกผลตัดสิน" },
  { slug: "data", label: "จัดการข้อมูล", hint: "Data Management", body: "จัดการทะเบียนข้อมูลและติดตามประวัติการนำเข้า" },
  { slug: "reports", label: "รายงาน & Audit", hint: "Reports & Audit", body: "ดูรายงานและประวัติรายการในระบบ" },
  { slug: "settings", label: "ตั้งค่า", hint: "Settings", body: "ดูนโยบายและการตั้งค่าขององค์กร" },
] as const;
