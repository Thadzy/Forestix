# WoodSense

WoodSense เป็นต้นแบบ TRL4 สำหรับตรวจสอบแหล่งที่มาของข้าวโพดเลี้ยงสัตว์ในจังหวัดน่าน โดยใช้ข้อมูลแปลง ผลจาก Forestix และหลักฐานสำหรับให้เจ้าหน้าที่ตรวจสอบ

B-01 วางฐาน Next.js, PostgreSQL, ระบบบัญชีและสิทธิ์, งานวิเคราะห์ Forestix และชุดข้อมูลสาธิต ส่วนหน้าธุรกิจทั้ง 11 หน้าใช้ EmptyState ระหว่างรอเชื่อมโมดูลในงานถัดไป

- [เริ่มใช้งานในเครื่อง](docs/QUICKSTART.md)
- [โครงสร้างฐานข้อมูล](docs/DATABASE_SCHEMA.md)
- [สถาปัตยกรรม](.agents/ARCHITECTURE.md)
- [ข้อกำหนดและผลตรวจ B-01](.agents/CODEX_B_REPORT.md)

ข้อมูลสาธิตประกอบด้วยผล Forestix ชุดฝึก 93 แปลงจาก commit `a3dd914` และแปลงจำลอง 107 แปลง ผลจาก Mock มีป้ายกำกับแยกจากผล Forestix

## E2E tests

- ติดตั้งด้วย `npm ci` และ `npx @playwright/test install chromium` ครั้งแรก
- **Local** ตั้ง `SEED_DEMO_PASSWORD` ใน environment แล้วรัน `npm run e2e` จาก root หรือ `apps/web` ชุดทดสอบจะ reset, migrate และ seed PGlite ที่ `.data/e2e` แล้วเปิด Next dev ที่ `http://127.0.0.1:3100` พอร์ตนี้ต้องว่างก่อนรัน
- **Remote read-only** ตั้ง `E2E_BASE_URL` เป็น origin ของ staging และ `E2E_PASSWORD` เป็นรหัสของบัญชีสาธิต แล้วรัน `npm run e2e` เมื่อกำหนด URL เอง ชุดทดสอบจะใช้ session จากการล็อกอินเพื่อตรวจแบบอ่านอย่างเดียว และข้ามการทดสอบที่ส่งคำสั่งเขียนหรือเพิกถอน session
- รัน unit และ integration tests ด้วย `npm test` ตามเดิม
