# เริ่มใช้งานในเครื่อง

ใช้ Node.js 22 ขึ้นไปและ npm คำสั่งทั้งหมดรันจาก root ของ repo

สร้าง `apps/web/.env.local` แล้วกำหนด `SEED_DEMO_PASSWORD` ตามค่าที่ทีมให้ไว้ ไฟล์นี้อยู่ใน Git ignore ตัวแปรอื่นดูได้จาก `.env.example` เมื่อ `DATABASE_URL` ว่าง ฐาน PGlite จะอยู่ที่ `.data/pglite`

```powershell
npm install
npm run db:migrate
npm run db:seed
npm run dev
```

เปิด [หน้าล็อกอิน](http://localhost:3000/login) แล้วกดอีเมลในตารางบัญชีสาธิตเพื่อกรอกอีเมล ระบบใช้รหัสจาก `SEED_DEMO_PASSWORD` ร่วมกันสำหรับ 7 บทบาท ได้แก่ `admin`, `compliance-officer`, `reviewer`, `factory`, `aggregator`, `collector` และ `viewer` ที่โดเมน `demo.woodsense.test`

หลังล็อกอิน เลือกฤดูกาลจากแถบบน แล้วกด Ctrl+K หรือ ⌘K เพื่อค้นหารหัสแปลง `NAN-MC-` หรือ `F-SYN-0001` ใช้บัญชี Admin หากต้องการเปิดครบ 11 หน้า บัญชี Compliance เปิดหน้าตั้งค่าได้จากคำสั่งค้นหาหรือ URL โดยตรงสำหรับสิทธิ์อ่านนโยบาย

## ตรวจระบบ

- [Health endpoint](http://localhost:3000/api/health) แสดงสถานะฐานข้อมูล โหมดและสถานะ adapter
- `POST /api/jobs` ใช้ session ของ Admin, Compliance Officer หรือ Reviewer ส่ง JSON `{"plotId":"<UUID>","cutoffDate":"2020-12-31"}` อ่านผลผ่าน `GET /api/jobs/<UUID>`
- `POST /api/jobs/tick` ใช้ `Authorization: Bearer <CRON_SECRET>` เพื่อประมวลผลงานค้าง ในเครื่อง `after()` เริ่มงานหลังตอบคำขอ
- `GET /api/evidence/<UUID>` ใช้ session และสิทธิ์เข้าถึงแปลง
- ตรวจโค้ดด้วย `npm run typecheck`, `npm run lint`, `npm test` และ `npm run build`

`npm run db:seed` ใช้ซ้ำได้และเก็บข้อมูลสาธิตชุดเดิม รหัสผ่านอ่านตอน seed ครั้งแรก ผู้ใช้ที่สร้างแล้วใช้รหัสเดิม

## PostgreSQL 16 ในเครื่อง

ตั้ง `POSTGRES_PASSWORD` ใน shell ที่รัน Docker Compose แล้วสั่ง `docker compose up -d postgres` กำหนด `DATABASE_URL` ใน `apps/web/.env.local` ให้ชี้ไปที่ฐาน `woodsense` บน `127.0.0.1:5432` แล้วรัน migrate และ seed ตามเดิม หากใช้โปรไฟล์ PostGIS ให้ใช้ service `postgis` และพอร์ต `5433`

ใช้ PGlite จาก app หนึ่ง process ต่อไดเรกทอรี ควรหยุด dev server ก่อนรัน migrate หรือ seed กับไดเรกทอรีเดียวกัน Login rate limit เป็นแบบ in-memory ราย process เมื่อใช้งานผ่าน reverse proxy ให้ตั้ง `APP_BASE_URL` และให้ proxy เขียนทับ `X-Forwarded-For` ด้วย IP ต้นทางที่เชื่อถือได้
