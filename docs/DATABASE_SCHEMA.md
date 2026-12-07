# โครงสร้างฐานข้อมูล

Schema ต้นทางอยู่ใน [schema.ts](../apps/web/src/server/db/schema.ts) และ SQL migrations อยู่ใน [database/migrations](../database/migrations) ใช้ `npm run db:generate` เมื่อแก้ schema และ `npm run db:migrate` เพื่อนำ migration ไปใช้ ทั้ง PGlite และ PostgreSQL ใช้ migration ชุดเดียวกัน

| กลุ่ม | ตาราง | ความสัมพันธ์หลัก |
| --- | --- | --- |
| องค์กรและสิทธิ์ | `organizations`, `users`, `roles`, `user_roles`, `sessions` | ผู้ใช้เป็นสมาชิกองค์กรและมีบทบาทผ่าน `user_roles` ฐานเก็บเฉพาะ hash ของ session token |
| ทะเบียนแปลง | `farmers`, `plots`, `plot_versions`, `crop_seasons` | แปลงอ้างถึงเกษตรกรและมีประวัติขอบเขตแบบ version รูปทรง GeoJSON ใช้ EPSG:4326 พร้อม bbox |
| ห่วงโซ่อุปทาน | `suppliers`, `vehicles`, `transactions`, `lots`, `lot_transfers`, `factory_intakes` | Supplier เชื่อมโครงข่ายผ่าน parent ธุรกรรมเชื่อมแปลง ผู้ค้า ฤดูกาล รถ และล็อต ล็อตเชื่อมกันด้วย MERGE / SPLIT / MOVE |
| Forestix | `analysis_jobs`, `ml_analysis_results`, `evidence_files` | Job อ้างถึงแปลง ผลวิเคราะห์ append-only และเชื่อมไฟล์ SVG ที่ sanitize แล้ว |
| โควตาและยอดคงเหลือ | `yield_quotas`, `stock_ledger`, `system_settings` | โควตาหนึ่งแถวต่อแปลงต่อฤดูกาล อ้างเวอร์ชันนโยบาย Ledger บันทึก movement ตามผู้ถือ ล็อต และฤดูกาล |
| ความเสี่ยงและการตรวจสอบ | `risk_assessments`, `anomaly_cases`, `investigations`, `investigation_notes`, `attachments`, `review_decisions`, `appeals` | เคสอ้างถึงหลักฐาน ผลตัดสินของคนเก็บแยกจากผล Forestix และมีผู้อนุมัติคนละคนกับผู้ตัดสิน |
| งานระบบและผลทดสอบ | `audit_logs`, `import_jobs`, `validation_runs`, `ground_truth_labels` | Audit เป็น append-only ผล Forestix `label_class` เก็บเฉพาะในป้าย `ML_REFERENCE` ส่วน anomaly labels ใช้ข้อมูลจำลอง |

- ตารางธุรกิจมี UUID, `organization_id`, แหล่งที่มาข้อมูล และ timestamp แบบ `timestamptz`
- น้ำหนักใช้ `numeric(14,3)` หน่วย kg ความชื้นใช้ `numeric(5,2)` หน่วย %
- มี index สำหรับองค์กร คีย์ต่างประเทศ bbox ของแปลง และ hash ของเอกสารธุรกรรม
- `organization_id + external_ref` ใช้ unique index เฉพาะเมื่อมีค่า `external_ref` และ anomaly dedupe key ใช้ unique ต่อองค์กร
- ดัชนีบางส่วนจำกัดงานวิเคราะห์ที่ยังทำงานอยู่ให้เหลือหนึ่งงานต่อแปลง การเขียนผลและการเปลี่ยนสถานะงานอยู่ใน transaction เดียวกัน
- Trigger ฐานข้อมูลปฏิเสธ UPDATE และ DELETE บน `ml_analysis_results` และ `audit_logs`
- PostgreSQL ใช้ node-postgres Pool และรองรับ URL แบบ pooled ฝั่ง PGlite ใช้ที่เก็บในเครื่องหรือ in-memory สำหรับ tests
