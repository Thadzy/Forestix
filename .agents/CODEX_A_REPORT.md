# A-03 · MVP fixes

Codex A เริ่มงานที่ `affeb32` และ Codex B รับช่วงตรวจและปิดงานบนสาขา `a-03-mvp-fixes` ใน worktree `WoodSense-a03` วันที่ 8 ธันวาคม 2026

## Status · PARTIAL

กำลังตรวจ Chromium บนพอร์ต 3100

## Branch / commits

- `affeb32` งานตั้งต้นของ Codex A
- `fba1ad7` คุมสถานะปุ่มระหว่าง hydration และแก้ความกว้างหน้าแผนที่บนมือถือ
- `0e49ff1` แก้ข้อความเมื่อผู้เสนอพยายามยืนยันเองและปรับ API contract ให้ตรงกับสิทธิ์
- `33c7712` อัปเดต permission matrix, architecture, product requirements และสถานะ QA ในเอกสาร

## ตรวจ `affeb32` เทียบกับโจทย์

| ข้อ | สิ่งที่พบใน `affeb32` | งานที่ต้องตรวจเพิ่ม |
|---|---|---|
| 1 · D-020 | Migration `0005` แปลงบทบาทเดิมและเก็บ assignment ที่ถูกรวมใน audit log โค้ดใช้ `ADMIN`, `OFFICER`, `MONITOR` มี 4 บัญชีสาธิต ป้ายไทย และ guard แยกอ่านกับเขียน มีการยืนยันต่างบัญชีสำหรับผลตรวจการรุกพื้นที่ การปรับธุรกรรม และการปรับบัญชีสต็อก | Permission matrix ใน Design Spec ยังเป็น 7 บทบาท ข้อความปฏิเสธผู้ยืนยันเป็น `????` และยังต้องตรวจหน้าเว็บกับ session จริง |
| 2 · QA-12–19 | Topbar ใช้ชื่อบทบาทเต็ม ช่อง ID/Ext. Ref/ล็อตกำหนด `nowrap` น้ำหนัก intake ที่ขาด trace แยกจากสต็อกต้นทาง กราฟ Trace เริ่มที่ 0.9 พร้อมย่อต้นทาง ตาราง Anomaly ย้ายวันที่ไว้ใต้ Case ID และมี tooltip โควตา pending แสดง `—` พร้อมป้ายและเพดานทฤษฎี Seed มี version guard และ reset แบบสำรองฐานเดิม การวาดและนำเข้า GeoJSON ตรวจขอบเขตจังหวัดน่านจากพิกัด | ภาพแผนที่ 390 PX ล้นจอ ตรวจ QA ทุกข้อซ้ำใน Chromium พร้อมตรวจ seed และ validation |
| 3 · D-023 | รายละเอียดแปลงและแผงแผนที่มีชื่อเกษตรกรและเบอร์จำลอง รายละเอียดแปลงและโควตาแสดงยอดสุทธิเทียบเพดานทฤษฎี ป้ายระดับความเสี่ยงใช้คำและสีเดียวกัน | ตรวจหน้าจริงทั้งสองขนาด และตรวจสถานะ pending ที่มียอดขาย |
| 4 · Model/Risk | `PlotRisk` แสดง reason code และคะแนนเรียงจากมากไปน้อยทั้งสองหน้า `SALES_ON_PENDING_PLOT` ใช้ 10 คะแนนโดยไม่มี anomaly ตาม D-014 และ `LINKED_LOT_ISSUE` ใช้ 5 คะแนนฝั่งแปลงตาม D-019 | อ่านค่า seed ของ `NAN-TWP-0054` และเทียบคะแนนรวมกับ UI |
| 5 · Browser QA | หลักฐานเดิมครอบคลุมบางส่วนของ Admin | ทวนการสร้างธุรกรรม นำเข้า CSV และรัน detection ด้วยการรอให้ UI พร้อม ทดสอบ Admin, Officer, Monitor และเก็บ evidence |

## เกณฑ์รับงานจาก baseline

| คำสั่งหรือเงื่อนไข | ผล |
|---|---|
| `npm run typecheck`, `npm run lint`, `npm test` | ผ่าน · 7 ไฟล์ / 116 tests |
| `npm run build` | รอผล release candidate |
| `npm run validate` | Demo `20261206` และ independent `20261219` ได้ seed ละ 112 TP / 0 FP / 0 FN |
| `npm run db:reset` แล้ว `npm run db:seed` | ผ่านบน `.data/a03-acceptance` · 1 องค์กร 4 ผู้ใช้ 200 แปลง 1,000 ธุรกรรม |
| Git | เริ่มที่ `affeb32` |

## ผล release candidate

- **Implemented & Verified** `npm run typecheck`, `npm run lint`, `npm test` 116/116 และ `npm run build` ผ่าน
- **Implemented & Verified** `npm run db:reset` แล้ว `npm run db:seed` บน PGlite แยก `.data/pglite-a03-verification` ได้ 4 ผู้ใช้ 200 แปลง 1,000 ธุรกรรม และ 60 factory intakes
- **Implemented & Verified** `npm run validate` ทั้ง seed `20261206` และ `20261219` ได้ 112 TP / 0 FP / 0 FN ต่อ seed
- **Partial** กำลังเก็บผล Chromium สำหรับทุกบทบาท ขนาด 1440×900 และ 390×844
- **Planned** workflow เปลี่ยนสิทธิ์รับซื้อแบบเต็ม, Reports & Audit, Settings และ Sentinel-2 รายเดือนอยู่ในรอบถัดไปตาม D-022

## Commands run + real output tails

```text
npm run typecheck
> @woodsense/web@0.1.0 typecheck
> tsc --noEmit

npm run lint
> eslint --config apps/web/eslint.config.mjs apps/web database --max-warnings 0

npm test
 Test Files  7 passed (7)
      Tests  116 passed (116)

npm run build
 ✓ Compiled successfully in 45s
 ✓ Generating static pages (35/35)
○  (Static)   prerendered as static content
ƒ  (Dynamic)  server-rendered on demand

npm run db:reset
Local PGlite migrations applied.

npm run db:seed
Seed counts: {"organizations":1,"users":4,"seasons":3,"plots":200,"forestixPlots":93,"syntheticPlots":107,"farmers":120,"collectors":12,"aggregatorsAndSilos":4,"factories":1,"vehicles":15,"transactions":1000,"lots":108,"lotTransfers":148,"factoryIntakes":60,"stockOpenings":108,"modelResults":200,"evidenceFiles":93,"verifiedDecisions":76,"mlReferenceLabels":93,"syntheticAnomalyLabels":112,"anomalyCases":174,"riskAssessments":600,"greenPlots":113,"eligibleGreenPlots":68,"purchases":840,"eligiblePurchases":672}

npm run validate
Dataset: Demo seed Seed: 20261206
OVERALL (micro)                    112     0     0    1.0000    1.0000  PASS
Dataset: Independent seed Seed: 20261219
OVERALL (micro)                    112     0     0    1.0000    1.0000  PASS
Targets: precision >= 0.70, recall >= 0.80
```

### ตัวอย่างคะแนนและโควตาจาก seed `20261206`

เทียบข้อมูลในฤดูกาล `2025-main` โดยตรงจาก PGlite ที่ reset และ seed ใหม่

| แปลง | Forestix | Risk | คะแนนรายปัจจัย |
|---|---|---|---|
| `NAN-TWP-0054` | GREEN | ต่ำ · 5 | `LINKED_LOT_ISSUE` +5 |
| `NAN-MC-0011` | GREEN | สูง · 75 | `OVERLAP_GT_20` +40, `DUPLICATE_TXN` +30, `LINKED_LOT_ISSUE` +5 |
| `NAN-PUA-0023` | GREEN | สูง · 90 | `QUOTA_OVER_100` +50, `OVERLAP_GT_20` +40 |

GREEN แสดงผลจาก Forestix คะแนน Risk รวมสัญญาณด้านขอบแปลง ยอดขาย และธุรกรรมด้วย `NAN-TWP-0054` จึงได้เพียง 5 คะแนนจากล็อตที่เชื่อมโยง ตาม D-019 คะแนน `MASS_BALANCE_VIOLATION` +35 ใช้กับล็อตและผู้ถือสต็อก ส่วน D-014 ให้ยอดขายของแปลง pending เพิ่ม `SALES_ON_PENDING_PLOT` +10 โดยใช้เพดานทฤษฎีตรวจยอดเกิน กฎที่ `affeb32` ตรงกับทั้งสองข้อนี้ จึงใช้คะแนนเดิม

`NAN-MC-0003` มียอดขาย 232 กก. เพดานทฤษฎี 12,776.4 กก. แสดงอัตรา 1.8% และคงเหลือ `—` ระหว่างรอยืนยันสิทธิ์ ตรวจ factory intake ทั้ง 60 รายการพบขั้นต่ำ 579 กก. การแก้ QA-14 คำนวณน้ำหนักของรายการ `missingTrace` แยกจากยอดต้นทางที่อาจติดลบ และจำกัดรายการปกติให้อยู่ในสต็อกที่มี

### ผลทวนรายการที่เคยค้างใน Chromium

ใช้ Playwright กับ Chrome ที่ติดตั้งในเครื่อง เนื่องจาก session นี้ไม่มี Browser plugin ทดสอบบนพอร์ต 3100 ด้วย PGlite แยกใน worktree ที่กำหนด

| อาการ | ผลตรวจและสถานะ |
|---|---|
| กดสร้างธุรกรรมแล้วไม่เจอ `supplierId` | ปุ่มใน HTML เดิมกดได้ระหว่างรอ React พร้อมใช้งาน แก้ให้เปิดปุ่มหลัง hydration ใน `fba1ad7` รอบ Admin ส่ง `POST /api/transactions` ได้ 201 และเปิดรายการที่สร้างได้ การอ่าน `response.json()` หลังเบราว์เซอร์เปลี่ยนหน้าเป็น race ในสคริปต์ทดสอบ จึงตรวจสถานะ HTTP แล้วอ่านรายการจากหน้าปลายทาง |
| กดนำเข้า CSV แล้วไม่เจอช่องไฟล์ | แก้ช่วงรอ hydration แบบเดียวกัน ทวนผ่านด้วยบัญชี Admin ตั้งแต่เลือกไฟล์ถึงข้อความ “นำเข้าแล้ว 1 รายการ” ทั้ง preview และ commit ได้ 200 |
| กดรัน detection แล้วรอ 45 วินาที | แก้การเปิดปุ่มก่อน hydration และทวนผ่านด้วย Admin รอบ dev ที่คอมไพล์แล้ว การเรียก service โดยตรงบนฐานแยกที่ใช้ seed เดียวกันใช้ 1.28 วินาที พบ 132 สัญญาณและไม่มีเคสใหม่ เวลา cold start ของ dev server เคยทำให้ Playwright หมดเวลารอก่อนเริ่ม flow |
| แผนที่มือถือกว้าง 430 PX บนจอ 390 PX | จำกัดคอลัมน์ grid ให้อยู่ใน viewport และใช้รูปแบบ topbar มือถือร่วมกันใน `fba1ad7` รอบ Admin วัดความกว้างหน้ากับ topbar ได้ 390 PX และเห็นปุ่มแผนที่ครบใน `verified-admin-390-map.png` |
| ข้อความปฏิเสธการยืนยันเป็น `????` | แสดงข้อความภาษาไทยว่าให้เจ้าหน้าที่หรือผู้ดูแลระบบอีกคนยืนยันใน `0e49ff1` |
| เอกสารบางส่วนยังระบุ 7 บทบาท | ปรับ API contract, Design Spec และ Architecture ให้ตรงกับ D-020 |

---

# WoodSense · A-01 Deployment strategy

สำรวจวันที่ 6 ธันวาคม 2026 (Asia/Bangkok) จาก checkout สาขา b-01-foundation, HEAD 6392f8d ณ ตอนตรวจ เครื่องนี้ใช้ Windows และ PowerShell

- **Implemented & Verified** สำรวจ CLI แบบอ่านอย่างเดียวและตรวจสถานะ GitHub CLI, Node/npm และ Docker พร้อมตรวจเอกสารผู้ให้บริการ
- **Partial** มีตัวเลือก hosting, PostgreSQL และ cron สำหรับ academic TRL4 demo ส่วนขนาดข้อมูลจริงและความถี่ที่ผู้ใช้ต้องรอยืนยันกับ release candidate
- **Unverified** สิทธิ์ Vercel/Neon และผู้ให้บริการอื่น รวมถึงการ build, migrate, seed, cron และ smoke test บน hosting จริง
- **Planned** Phase 7 (A-02) หลัง R-1, D-011 และ D-013 พร้อม release SHA ที่ระบุในคำอนุมัติ

## Available accounts/CLIs

**GitHub** มี session จาก keyring ที่ใช้ได้สำหรับ `github.com` และ API คืน personal plan เป็น `pro` แต่ `git remote` ของ WoodSense คืน output ว่าง สิทธิ์และ billing quota ของ repository ปลายทางจึงยังไม่ยืนยัน ตัดชื่อบัญชีและ token ออกจาก output และยกมาเฉพาะบรรทัดที่เกี่ยวข้อง

```text
> gh --version
gh version 2.102.0 (2026-09-30)

> gh auth status
github.com
  ✓ Logged in to github.com account [REDACTED] (keyring)
  - Active account: true
  - Git operations protocol: https
  - Token: [REDACTED]
exit=0

> gh api user --jq '.plan.name // empty'
pro
exit=0

> git remote
```

**CLI บน PATH** ผลจริงจาก `where.exe` กรณีไม่พบทุกตัวคืน exit 1 พร้อมข้อความเดียวกันด้านล่าง ไม่พบ Vercel shim ใน npm global bin, npm/npx cache ตำแหน่งมาตรฐาน และ checkout นี้ จึงงด `npx --yes vercel@latest whoami` เพราะอาจดาวน์โหลดและเขียน cache การตรวจแบบอ่านอย่างเดียวไม่พบ `auth.json` ของ Vercel ในตำแหน่งที่ตรวจ และไม่พบ `.vercel/project.json` ที่ root หรือ `apps/web` สถานะบัญชี Vercel ยังไม่ยืนยัน

```text
> where.exe vercel
INFO: Could not find files for the given pattern(s).
> where.exe neonctl
INFO: Could not find files for the given pattern(s).
> where.exe neon
INFO: Could not find files for the given pattern(s).
> where.exe supabase
INFO: Could not find files for the given pattern(s).
> where.exe flyctl
INFO: Could not find files for the given pattern(s).
> where.exe fly
INFO: Could not find files for the given pattern(s).
> where.exe railway
INFO: Could not find files for the given pattern(s).
> where.exe wrangler
INFO: Could not find files for the given pattern(s).
> where.exe render
INFO: Could not find files for the given pattern(s).
> where.exe render-cli
INFO: Could not find files for the given pattern(s).
> where.exe psql
INFO: Could not find files for the given pattern(s).
> where.exe gh
C:\Users\nomna\AppData\Local\Microsoft\WinGet\Packages\GitHub.cli_Microsoft.Winget.Source_8wekyb3d8bbwe\bin\gh.exe
> where.exe docker
C:\Program Files\Docker\Docker\resources\bin\docker
C:\Program Files\Docker\Docker\resources\bin\docker.exe
> node --version
v26.13.1
> npm.cmd --version
11.20.0
```

**บัญชี hosting/DB อื่น** ยังไม่ยืนยัน ผลตรวจเฉพาะการมีอยู่ของชื่อ env ใน Process และ User เป็น `False` ทั้งคู่สำหรับ `VERCEL_TOKEN`, `NEON_API_KEY`, `SUPABASE_ACCESS_TOKEN`, `FLY_API_TOKEN`, `RAILWAY_TOKEN`, `RAILWAY_API_TOKEN`, `CLOUDFLARE_API_TOKEN`, `CF_API_TOKEN` และ `RENDER_API_KEY` การตรวจนี้ไม่ครอบคลุม session ในเบราว์เซอร์หรือ secret store อื่น

**Docker** มี CLI และ Compose อยู่แล้ว แต่ engine ตอบไม่ได้จาก context ปัจจุบัน จึงยังใช้ยืนยัน PostgreSQL 16 ผ่าน Compose ไม่ได้

```text
> docker --version
Docker version 29.9.2, build a82e528
> docker compose version
Docker Compose version v5.6.1
> docker context show
desktop-linux
> docker version
failed to connect to the docker API at npipe:////./pipe/dockerDesktopLinuxEngine; check if the path is correct and if the daemon is running: open //./pipe/dockerDesktopLinuxEngine: The system cannot find the file specified.
exit=1
```

## Recommendation + alternatives with free-tier limits

**แนะนำ Vercel Hobby + Neon Free (PostgreSQL 16)** สำหรับ demo ส่วนบุคคลเพื่อการศึกษา เมื่อ Firm ยืนยันว่าเข้าเงื่อนไข non-commercial ของ Hobby และ QA ยืนยันว่า import ทั้งสองชนิดทำงานตามขนาดที่ระบุไว้ Next.js 15 App Router และ Route Handlers ใช้ Node.js runtime ได้โดยตรง เลือก Neon AWS Singapore และ Vercel Functions `sin1` เมื่อ scope ที่ใช้เลือก region ได้ ใช้ TLS และ pooled `DATABASE_URL` ฝั่งแอป ส่วน migration และ backup ใช้ direct connection PostgreSQL ไม่มี dependency บังคับบน PostGIS ตาม D-002. [Next.js on Vercel](https://vercel.com/docs/frameworks/full-stack/nextjs), [Vercel regions](https://vercel.com/docs/functions/configuring-functions/region), [Neon regions](https://neon.com/docs/introduction/regions), [Neon pooling](https://neon.com/docs/connect/connection-pooling)

| ตัวเลือก | Free-tier limits และความเหมาะสม |
|---|---|
| **Vercel Hobby — แอปหลัก** | $0 สำหรับงานส่วนตัว non-commercial รวม 1 ล้าน Function invocations, 4 CPU-hours, 360 GB-hours ของ provisioned memory และ 100 GB Fast Data Transfer ต่อเดือน ด้วย Fluid Compute ฟังก์ชัน Hobby ได้ 2 GB และสูงสุด 300 วินาที ส่วน request body ค่าเริ่มต้น 4.5 MB และ response แบบไม่ stream สูงสุด 4.5 MB โหมดรับ 20 MiB รุ่น beta ต้องใช้ Performance 4 GB ซึ่งมีบน Pro/Enterprise โควตา import จึงเป็นเงื่อนไขก่อนเลือก Vercel. [Hobby](https://vercel.com/docs/plans/hobby), [Function limits](https://vercel.com/docs/functions/limitations) |
| **Neon Free — PostgreSQL หลัก** | $0, 100 CU-hours/โปรเจกต์/เดือน, พื้นที่ Postgres 1 GB/โปรเจกต์ (รวมทั้งบัญชี 20 GB), public transfer 5 GB/โปรเจกต์/เดือน, 100 โปรเจกต์และ 10 branches ต่อโปรเจกต์ Auto-scale ถึง 2 CU และพักหลัง idle 5 นาที Instant restore สูงสุด 6 ชม. หรือ 1 GB ของ change history แล้วแต่ถึงก่อน และมี manual snapshot 1 รายการ เมื่อ compute/transfer หมด PostgreSQL ถูก suspend จนถึงรอบถัดไป. [Neon plans](https://neon.com/docs/introduction/plans), [Neon Free limits](https://neon.com/faqs/free-plan-limits-and-quotas) |
| **Render Free Web Service + Neon — ทางเลือกแรกเมื่อไฟล์ import ต้องส่งตรงเข้าแอป** | Native Node/Next.js start command ใช้ 750 instance-hours/เดือนต่อ workspace, พักหลังไม่มี inbound 15 นาที และปลุกกลับประมาณ 1 นาที filesystem เป็นแบบชั่วคราว Render Cron มีขั้นต่ำ $1/งาน/เดือน จึงจับคู่กับ scheduler ภายนอกสำหรับแผน $0 ส่วน Render Free Postgres หมดอายุหลัง 30 วัน ให้ใช้ Neon ต่อ ตรวจ payload และ latency ที่ Render จริงก่อนเลือก. [Render for Next.js](https://render.com/docs/deploy-nextjs-app), [Free instances](https://render.com/docs/free), [Render Cron](https://render.com/docs/cronjobs) |
| **Supabase Free — DB สำรอง** | Postgres 500 MB/โปรเจกต์, 5 GB egress, 2 active projects และพักหลังไม่ใช้งาน 1 สัปดาห์ ไม่มี automatic backup/PITR ใน Free ใช้ Drizzle กับ Postgres ต่อได้ เลือก direct หรือ session pooler ให้ตรงกับ network และ migration Supabase Cron ใช้ `pg_cron` และ `pg_net` ยิง HTTP ได้เมื่อยืนยันการจำกัดสิทธิ์ DB และการจัดการ header secret. [Supabase Pricing](https://supabase.com/pricing), [Postgres connection modes](https://supabase.com/docs/guides/database/connecting-to-postgres), [Supabase Cron](https://supabase.com/docs/guides/cron), [Vault และ pg_net](https://supabase.com/docs/guides/functions/schedule-functions) |
| **Railway Free + Neon — ทางเลือก Node สำรอง** | เอกสารสดระบุ $5 resource usage/เดือน, ไม่ต้องใช้บัตร, 1 โปรเจกต์สูงสุด 3 services, RAM 0.5 GB และ 1 vCPU ต่อ service, volume 0.5 GB หยุดเมื่อเครดิตหมดและพักได้เมื่อ idle ใช้ scheduler ภายนอกบน Free มี trial 30 วันพร้อมเครดิต $5 แบบครั้งเดียว ตรวจหน้า Plan ของบัญชีอีกครั้งก่อนเลือก เพราะผลค้นหาที่แคชยังแสดง $1/เดือน. [Railway Free (เอกสารสด)](https://docs.railway.com/pricing/free-plan.md), [Railway Plans](https://docs.railway.com/pricing/plans) |
| **Cloudflare Workers Free + Neon — ทำได้เมื่อพอร์ตและทดสอบ** | 100,000 requests/วัน, 10 ms CPU/HTTP หรือ Cron invocation ใน Workers Free แบบมาตรฐาน และ 5 Cron Triggers/บัญชี Next.js ใช้ adapter บน Workers runtime จึงต้องพิสูจน์ Drizzle driver, bcryptjs, SVG sanitizer และ job runner ภายใต้ข้อจำกัด CPU เหมาะกว่าในบทบาท scheduler ที่ส่ง HTTPS อย่างเดียว โดยยังคงแอปไว้บน Node host. [Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/), [Workers limits](https://developers.cloudflare.com/workers/platform/limits/), [Cloudflare Next.js](https://developers.cloudflare.com/workers/framework-guides/web-apps/nextjs/) |
| **Fly.io + Neon — รองรับ Node container แต่ไม่เลือกสำหรับโจทย์ $0** | ฟรีแบบไม่ผูกบัตรได้เครดิตครั้งเดียว $1 หมดอายุ 7 วัน การใช้ $5/เดือนต้องผูกบัตร และเมื่อเกินโควตา Fly ระบุว่าจะเปลี่ยนเป็น Pay As You Go อัตโนมัติและคิดค่าทั้งเดือน. [Fly.io Free Plan](https://docs.fly.io/about/free-plan) |

## Env vars

รายการตาม ARCHITECTURE §10 ค่ายืนยันจาก release handoff และกำหนด Environment ให้ตรงกับ Preview/Production ตั้งค่าลับผ่าน provider หรือ inject ใน migration/seed session ที่ควบคุมได้ ใช้ค่าคนละชุดระหว่างสอง environment

| ตัวแปร | ใช้ใน Phase 7 |
|---|---|
| `DATABASE_URL` | ลับและจำเป็นใน hosted runtime ใช้ Neon pooled URL พร้อม TLS และ DB role ตามสิทธิ์ที่แอปต้องใช้ Direct URL ของ DB เดียวกันใช้ชั่วคราวสำหรับ migrate/backup ตาม tooling และ contract ของ RC ตรวจชื่อฐาน/branch ก่อนรัน ห้ามปล่อยว่างเพราะสถาปัตยกรรมจะเลือก PGlite |
| `SESSION_SECRET` | ลับ สุ่มค่าแยกแต่ละ environment และตรวจพฤติกรรม session/การหมุนค่าตาม RC |
| `SEED_DEMO_PASSWORD` | ลับ ป้อนใน seed session สำหรับสร้างบัญชี demo ตรวจ contract เพิ่มก่อนกำหนดให้ runtime หากมี admin reset ที่ต้องใช้ค่า seed |
| `FORESTIX_MODE` | `OFFLINE` เป็นค่าหลักหลัง D-011 อนุมัติการเผยแพร่ข้อมูล Preview ที่ยังไม่มี consent ต้องใช้ชุดข้อมูล synthetic และตรวจว่า artifact ไม่มี train outputs ก่อนเปิดให้คนอื่นเข้าถึง |
| `FORESTIX_API_URL`, `FORESTIX_API_KEY` | จำเป็นเมื่อมีการอนุมัติและยืนยันโหมด `LIVE` ในอนาคต ให้เว้นไว้ใน Phase 7 สำหรับ `OFFLINE`/`MOCK` โดย API key เป็น secret |
| `CRON_SECRET` | ลับ ใช้ค่าสุ่มที่แยกจาก session และ DB ส่งผ่าน `Authorization: Bearer …` ตรวจว่า runtime ปฏิเสธคำขอหาก env หายหรือ header ผิด และตั้งค่าก่อนสร้าง deployment |
| `APP_BASE_URL` | HTTPS origin ของ environment ตั้งเป็น canonical production origin ก่อนสร้าง production build ตรวจ callback, redirects, cookies และลิงก์ด้วย origin จริง |
| `NODE_ENV` | Host จัดการโหมด production ของ Next.js ตรวจว่าคุกกี้และ runtime ใช้ production behavior |
| `DEMO_SHOW_PASSWORD` | พบเพิ่มใน `.env.example` ของ foundation ที่กำลังทำอยู่ ค่าในตัวอย่างคือ `false` ให้ยืนยันว่า RC ใช้ค่านี้ควบคุมการแสดงรหัสอย่างไร และใช้ `false` บน public demo |

บันทึก release SHA ที่ `/api/health` ต้องคืนจากกลไกที่ Codex B ระบุใน handoff และตรวจว่ามีแม้ deploy ผ่าน CLI จาก local checkout ชื่อ env เพิ่มเติมต้องอิง RC. [Vercel environment variables](https://vercel.com/docs/environment-variables)

## Cron

1. **แนะนำ Vercel Schedules (public beta)** เมื่อเปิดใช้ได้บน Hobby scope และ Firm ยอมรับ beta ให้ Codex B ใส่ static path schedule ชื่อ `jobs-tick` ใน release config โดยใช้ `/api/jobs/tick`, `*/15 * * * *` และ HTTP method ตาม handler จริง (`requestMethod: GET` หากเป็น GET เพราะค่าเริ่มต้นของ Schedules คือ POST) ตั้ง `CRON_SECRET` ให้ Vercel ส่ง Bearer header รอบถี่สุดของ Hobby คือ 15 นาที และมี jitter ได้อีก 15 นาที จึงอาจรอใกล้ 30 นาทีแม้ dispatch ได้ตามปกติ โควตา Hobby ต่อทีมคือ 5,000 runs (รวม manual) และ 500 dynamic creations ต่อรอบ รอบทุก 15 นาทีใช้ 2,880–2,976 runs ต่อเดือนที่มี 30–31 วันเมื่อเปิด schedule เดียว ใช้ทุก 30 นาทีได้เมื่อรอเพิ่มได้หรืออยากลด DB usage เปิด Preview scheduler เฉพาะช่วงทดสอบกับฐานแยก แล้วทดสอบ **Run now + รอบอัตโนมัติจริง** หลังขึ้น production. [Schedules](https://vercel.com/docs/schedules), [Limits](https://vercel.com/docs/schedules/limits), [Path authentication](https://vercel.com/docs/schedules/handle-runs), [Preview และ jitter](https://vercel.com/docs/schedules/concepts)
2. **ทางเลือกแบบ daily** หาก Firm ยอมรับการรอรอบรายวัน ใช้ Vercel Cron Jobs เดิม `0 19 * * *` UTC (02:00–02:59 น. ของวันถัดไปในไทย) เรียก GET ใน production ผ่าน `CRON_SECRET` Hobby จำกัดหนึ่งครั้งต่อวันต่อ job และเวลาคลาดเคลื่อนได้ในชั่วโมงที่กำหนด Cron เดิมไม่ retry เมื่อฟังก์ชันล้ม ถ้าการสาธิตต้องรอผลทันที ให้กำหนดวิธี tick แบบ manual ที่ผู้มีสิทธิ์ใช้จาก secret store. [Cron pricing](https://vercel.com/docs/schedules/cron-jobs/usage-and-pricing), [Cron operation](https://vercel.com/docs/schedules/cron-jobs/manage-cron-jobs)
3. **ทางเลือก external** เมื่อใช้ Render หรือ beta ไม่ผ่าน ใช้ GitHub Actions ใน repo ที่ Firm อนุมัติ เก็บ token ใน Actions Secrets ตั้ง schedule บน default branch เช่น `17,47 * * * *` UTC และมี `workflow_dispatch` สำหรับทดสอบ ใช้ Linux runner, จำกัด timeout, ตั้ง concurrency และออก nonzero เมื่อ HTTP ไม่สำเร็จ GitHub ระบุว่าตั้งได้ถี่สุด 5 นาที แต่ 30 นาทีใช้ขั้นต่ำ 1,440–1,488 นาที/เดือนใน private repo หากแต่ละ job ถูกปัดเป็น 1 นาที จากโควตา Free 2,000 นาทีรวม workflow อื่น ทุก 15 นาทีจะเกินโควตา Private ส่วน Public ใช้ standard runner ฟรี แต่ schedule อาจล่าช้าและถูกปิดหลังไม่มี repo activity 60 วัน หากต้องการถี่กว่าและมีบัญชีอยู่แล้ว ใช้ Cloudflare Worker + Cron Trigger เรียก endpoint เดิมผ่าน Worker Secret โดยตรวจ CPU/timeout และ replay ใน Preview. [GitHub schedule](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule), [Actions billing](https://docs.github.com/en/billing/concepts/product-billing/github-actions), [การปัดนาที](https://docs.github.com/en/actions/how-tos/monitor-workflows/view-job-execution-time), [Cloudflare Cron Triggers](https://developers.cloudflare.com/workers/configuration/cron-triggers/)

เปิด scheduler เพียงแบบเดียวต่อ environment ให้ endpoint ตอบตรงผ่าน HTTPS และผ่าน bearer validation ก่อน claim งาน ไม่มี cache หรือ redirect ทดสอบเรียกซ้ำและเรียกพร้อมกัน ตรวจ atomic job claim, ขนาด batch, การกู้ `PROCESSING` ที่ค้างหลัง timeout และบันทึกเวลา/จำนวนงาน/status แบบไม่พิมพ์ secret Schedules แบบ path อาจส่งซ้ำหรือส่งช้าได้ งดตั้ง reset demo รายคืนเป็นค่าเริ่มต้นจนกว่า Firm จะอนุมัติการเขียนทับข้อมูล demo. [Vercel scheduled runs](https://vercel.com/docs/schedules/handle-runs)

## Step-by-step Phase 7 plan

ขั้นตอนสำหรับ A-02 เมื่อได้รับอนุมัติ ตอนตรวจซ้ำพบ `package.json` และ lockfile ของ Codex B ใน working tree สคริปต์ root ประกาศ `npm run build`/`npm run start` ที่เรียก `next build`/`next start` ผ่าน `@woodsense/web` และประกาศ `npm run db:migrate`/`npm run db:seed` ตรวจชื่อคำสั่งจากไฟล์แล้ว ส่วน `database/seed.ts` และ release handoff ยังไม่พบ การรันจริงต้องยืนยันกับ RC

1. **รับ release handoff จาก Claude/Codex B** ให้ครบ release SHA เต็ม, branch, build/start commands, env, DB schema/reqs, migrate/seed, storage/fixtures, health, URL, smoke และ rollback ตรวจ R-1 ใน `QA_REPORT.md` และยืนยันคำสั่ง `DEPLOY APPROVED` ที่ระบุ SHA ตรงกัน ตรวจ D-011 ก่อนนำ train outputs ขึ้นที่ที่คนภายนอกเข้าถึงได้
2. **ยืนยันบัญชีและเป้าหมาย** ให้ Firm ยืนยัน scope ที่เป็นเจ้าของและเห็น Free/Hobby จริง เลือก Vercel + Neon เมื่อผ่านเงื่อนไข upload ในตาราง หากต้องรักษา 5 MB/10 MB แบบส่งตรงและไม่มีวิธีผ่านข้อจำกัด Vercel ให้ใช้ Render + Neon หลังทดสอบขนาดดังกล่าวจริง อนุมัติ repo ปลายทางเฉพาะเมื่อใช้ Git integration หรือ GitHub Actions
3. **ตรึงแหล่ง build** ทำ checkout แยกของ SHA ที่อนุมัติ ตรวจ `git rev-parse HEAD` และ `git status --porcelain` ให้ตรงและสะอาด ใช้ lockfile และ Node LTS major ที่ RC ผ่าน QA และ host รองรับ ตั้ง Vercel Framework Preset = Next.js, Root Directory = `apps/web` และยืนยันว่า build เข้าถึง lockfile/workspaces กับไฟล์นอก root ที่จำเป็น เปิด Include source files outside Root Directory เฉพาะเมื่อจำเป็น ตรวจ bundle/fixture provenance และตัดไฟล์อ้างอิงหรือข้อมูลไม่อนุมัติจากชุดส่งให้ host ใช้ `npm ci` และคำสั่ง build ที่ RC ระบุ ถ้าเลือก Render ให้ใช้ Node Web Service พร้อม build/start จาก handoff ซึ่ง bind `0.0.0.0` และอ่าน `PORT` ที่ Render กำหนด. [Vercel monorepos](https://vercel.com/docs/monorepos), [Node versions](https://vercel.com/docs/functions/runtimes/node-js/node-js-versions), [Render Web Services](https://render.com/docs/web-services)
4. **ตั้ง DB แยกสำหรับ Preview และ Production** เลือก Neon PostgreSQL 16 ใน Singapore ใช้คนละ project หรือ branch ที่ไม่มีข้อมูลร่วมกันและมี credentials แยก ตั้ง env ตามตาราง ตรวจ target DB ก่อนทุก migration สำหรับฐานเดิม บันทึก timestamp และสร้าง snapshot/branch หรือ logical backup ตามสิทธิ์และพื้นที่ พร้อมทดสอบ restore ในฐานแยก สำหรับฐานใหม่บันทึกว่าไม่มีข้อมูลเดิม
5. **เตรียม Preview และทดสอบ migration/seed** รัน `npm run db:migrate` และ `npm run db:seed` จาก repo root หาก RC ยืนยันสองคำสั่งนี้ ใช้ direct `DATABASE_URL` ใน migration session และใช้ pooled URL ใน web runtime ตรวจ migration ledger, schema, PostgreSQL 16, seed counts ตาม manifest และทดสอบ seed ซ้ำใน Preview โดยไม่สร้างข้อมูลซ้ำ ใช้ seed/snapshot ที่อนุมัติเท่านั้น จากนั้น deploy Preview ของ SHA เดียวกัน ป้องกัน URL ด้วย Vercel Authentication/Standard Protection หรือระบบจำกัดการเข้าถึงที่ยืนยันจริง แล้วทำ smoke test รวม payload และ scheduler. [Deployment Protection](https://vercel.com/docs/deployment-protection)
6. **เตรียม Production ภายใต้ approval** ตั้ง production env และเตรียม DB บน branch ที่ยืนยันแล้ว รัน migrate แยกจาก build/start เพียงครั้งเดียวต่อ release รัน seed ให้ฐาน demo ใหม่ตามแผนที่อนุมัติ และตรวจ readback ก่อนเปิด traffic การใช้ข้อมูล demo ในฐานที่มีข้อมูลอยู่แล้วต้องอิง migration/seed contract และการอนุมัติชัดเจน
7. **Stage และเปิด URL ตามลำดับ** สำหรับ Vercel CLI เลือก project/scope ที่ Firm ยืนยัน ใช้ CLI version ที่ยืนยันจาก checkout ที่ล็อก SHA หากใช้ Git integration คุม production auto-assignment และตรวจ commit SHA ทุกครั้ง ยังไม่มี Git remote และไม่ต้องพึ่ง Git push เมื่อใช้ CLI ที่อนุมัติ เมื่อพร้อมใช้ `vercel deploy --prod --skip-domain` เพื่อสร้าง production build โดยยังไม่ผูก production domain ตรวจ build/deployment ID, production env, health, DB และ access policy ของ staged URL แล้วใช้ `vercel promote <staged-deployment-id-or-url>` สำหรับ ID ที่ตรวจแล้ว ชื่อปลายทางใช้ HTTPS `vercel.app` ที่ยืนยันจาก project ก่อน build หากเลือก Render ให้สร้าง service ตรง SHA ใน repo ที่อนุมัติ ปิด auto-deploy ระหว่างทดสอบและใช้คำสั่ง start ตาม handoff. [Vercel CLI](https://vercel.com/docs/cli/deploy), [Staged promotion](https://vercel.com/docs/deployments/promoting-a-deployment)
8. **ตรวจหลังเปิด production** ทำ smoke checklist บน canonical URL และดูรอบ cron จริงก่อนลงสถานะยืนยัน บันทึก full SHA, deployment ID, URL, region, migration/seed status, ผล smoke และ scheduler execution time แบบไม่มี secrets ใน `.agents/DEPLOYMENT_STATUS.md` ตอน A-02 พร้อมส่งให้ Claude ทำ Phase 8

Vercel Hobby ไม่รองรับการเชื่อม Git integration กับ private repo ของ GitHub organization โดยตรง ใช้ CLI จาก checkout ที่ Firm อนุมัติและทดสอบ provenance หรือเลือก host ที่รองรับ repo ตามนโยบายทีม. [Vercel Git deployment](https://vercel.com/docs/git)

## Smoke test checklist

รายการสำหรับ QA หลังมี deployment ใช้ Preview ก่อนทำรายการที่สร้างหรือแก้ข้อมูล

- [ ] ตรวจ HTTPS, canonical URL, redirect และไม่มีเนื้อหา mixed content เปิดด้วย session ใหม่เพื่อยืนยันว่า Preview ติด protection จริงและ Production เปิดตามขอบเขตที่อนุมัติ
- [ ] `GET /api/health` ตอบ 200, `status` ปกติ, `db: ok`, adapter mode/health ตาม handoff, `version` ตรง release SHA, `time` ถูกต้อง และไม่คืน config หรือ credentials ตรวจว่าใช้ Neon ใน hosted environment และวัดหลัง DB ตื่นจาก idle
- [ ] Login/logout และ session จากบัญชี demo ที่อนุมัติ ตรวจ cookie `HttpOnly`, `Secure`, `SameSite=Lax`; ตรวจทั้ง 7 roles ตาม RC, negative case สำหรับ route/API ที่เกินสิทธิ์ และการแยกข้อมูลตามองค์กร
- [ ] เปิดทั้ง 11 หน้าตาม handoff ตรวจหน้า map/plot, demo banner, provenance, SVG evidence, CSP และไม่มี console หรือ network error ที่กระทบ flow
- [ ] ใน Preview ทดสอบ GeoJSON/CSV ใกล้ขอบเขต 5 MB/10 MB รวม multipart overhead และเพดานจำนวน vertices/rows ที่สเปกระบุ ทดสอบไฟล์เกิน limit พร้อมข้อความผิดพลาด ตรวจ import replay ไม่สร้างธุรกรรมซ้ำ รวมไฟล์หรือ response ขนาดใหญ่ที่เป็นส่วนหนึ่งของ demo
- [ ] ตรวจ migration version, seed counts ตาม RC, cohort ตามฤดู, `FORESTIX_TRAIN`/`SYNTHETIC` และ audit log ใน DB ตรวจว่า `label_class` ไม่ถูกส่งเป็นผลทำนาย และ admin reset ถูกจำกัดสิทธิ์ตามที่อนุมัติ
- [ ] Tick ด้วย Bearer header ถูกต้องแล้วตอบสำเร็จและประมวลผล job ที่สร้างใน scope ทดสอบจริง ตรวจ job เปลี่ยนจาก `QUEUED` ไปสถานะปลายทาง ตรวจคำขอไม่มี/ผิด secret ถูกปฏิเสธ การเรียกซ้ำหรือพร้อมกันไม่ประมวลผลซ้ำ และงานค้างกลับมาดำเนินการได้ตาม contract
- [ ] จาก scheduler เห็น manual run และรอบอัตโนมัติจริงอย่างน้อยหนึ่งรอบ ตรวจ HTTP, job log และข้อมูลใน DB ตรงกัน บันทึก UTC และเวลาไทย พร้อมตรวจ CPU/latency/usage หลัง warm และ cold start
- [ ] ตรวจว่า URL และ logs ไม่มี secrets หรือข้อมูลที่ยังไม่ได้รับ consent แล้วส่งหลักฐานให้ Claude สำหรับ acceptance

## Rollback

1. ระบุ incident, release SHA/ID, เวลาที่เริ่ม และ migration ล่าสุด พัก scheduler ที่ใช้อยู่ก่อน หากมีความเสี่ยงต่อข้อมูลให้หยุดการเขียนหรือพัก public project ตามกลไกที่ทดสอบไว้ และเก็บหลักฐานแบบตัด secrets
2. ถ้า DB schema รองรับแอปเวอร์ชันก่อน ใช้ Vercel Dashboard → Deployments → Instant Rollback ไปยัง production ก่อนหน้าที่เคยผ่าน smoke หรือ `vercel rollback <previous-production-id-or-url>` แล้วตรวจ `vercel rollback status` Hobby ย้อนผ่าน Instant Rollback ได้ถึง production ก่อนหน้าหนึ่งรายการ ตรวจ env, secret และ cron หลังสลับ เพราะ deployment ก่อนหน้าใช้ config ตอน build และอาจเปิดตารางเดิมขึ้นมาอีก. [Vercel Instant Rollback](https://vercel.com/docs/instant-rollback), [CLI](https://vercel.com/docs/cli/rollback)
3. ถ้า schema หรือข้อมูลเสีย ให้รักษาฐานปัจจุบันไว้และกู้ข้อมูลจาก pre-release snapshot/branch, PITR หรือ logical backup ไปฐานแยก ตรวจจุดเวลาที่กู้ได้, ข้อมูลที่เขียนหลังจุดกู้, counts และความเข้ากันได้กับ app SHA ก่อนสลับ `DATABASE_URL` หลังอนุมัติการกู้ข้อมูล ให้ deploy ใหม่เมื่อจำเป็นเพื่อให้ build ได้ค่า env ใหม่ การ rollback แอปและการกู้ DB เป็นคนละขั้นตอน. [Neon restore limits](https://neon.com/docs/introduction/plans)
4. กรณี first release ไม่มี production ก่อนหน้า ให้พัก scheduler และพัก public access บน Vercel ผ่าน Project Settings → General → Pause Project หาก scope ที่จะใช้มีสิทธิ์และเห็นเมนูนี้ จากนั้นใช้ release ที่แก้แล้วผ่าน gate เดิม สำหรับ Render ให้ทดสอบวิธีพัก service และกลับไปยัง SHA ก่อนหน้าจากเจ้าของ service ไว้ก่อนเปิดใช้จริง แล้วตรวจ DB compatibility เช่นเดียวกัน. [Managing Vercel projects](https://vercel.com/docs/projects/managing-projects.md)
5. รัน health, auth, read/write ที่ได้รับอนุญาต และ tick smoke ซ้ำ คง scheduler ไว้ในสถานะพักจนยืนยัน DB และ cron configuration แล้ว บันทึก timeline, restored SHA/DB และ last good URL ใน A-02

## Needs Product Owner

- ยืนยันว่าจะใช้เป็น demo ส่วนตัวเพื่อการศึกษาแบบ non-commercial ตาม Vercel Hobby และระบุ scope/account ของ Vercel และ Neon ที่ใช้ได้จริง หาก dashboard ขอ login หรือ accept terms ให้ Firm ทำด้วยตนเอง. [Hobby eligibility](https://vercel.com/docs/limits/fair-use-guidelines#commercial-usage)
- ยืนยันว่ารอรอบ job ระดับ 15 นาทีได้หรือไม่และยอมรับ Schedules beta หรือเลือก daily/external scheduler รวมถึงผู้ที่ได้รับสิทธิ์ manual tick
- อนุมัติตำแหน่งและ visibility ของ Git repository หากต้อง push หรือใช้ Git integration/Actions และอนุมัติด้วยตนเองหากต้องให้ provider เข้าถึง repo
- ยืนยันการได้รับ consent จากทีม Forestix ตาม D-011 สำหรับ train outputs, plot geometry และหลักฐานที่จะเผยแพร่ พร้อมระบุว่าใครเข้าถึง demo ได้และจะแจก credential ของแต่ละ role อย่างไร
- หลัง Claude ผ่าน R-1 และ RC ผ่านเงื่อนไข upload/cron/rollback ให้ Firm ออกคำอนุมัติ `DEPLOY APPROVED` พร้อม full release SHA ตาม D-013 และยืนยันการ seed/reset หรือกู้ข้อมูลหากขั้นตอนนั้นจะเขียนทับข้อมูลที่มีอยู่

## Risks

| ความเสี่ยง | สิ่งที่ต้องพิสูจน์ก่อนเปิด demo |
|---|---|
| ขนาด import เกิน Vercel Hobby | ARCHITECTURE §8 ให้ GeoJSON 5 MB และ CSV 10 MB ขณะที่ทางเข้า Function ปกติ 4.5 MB รวม payload ทั้งหมด ต้องให้ Codex B ส่งวิธีขนส่งไฟล์ที่ผ่าน QA เช่น direct upload ไป storage ที่อนุมัติและตรวจขนาด/สิทธิ์ หรือใช้ Render หลังทดสอบทั้งสองขนาดจริง |
| Cron กิน DB quota หรือทำงานซ้ำ | ที่ 0.25 CU และสมมติ DB ตื่นเพียง 5 นาทีต่อ run ทุก 15 นาที จะใช้ประมาณ 60–62 CU-hours/เดือนเฉพาะ cron ก่อนรวม query/runtime อื่น ปลุกทุก 5 นาทีอาจทำให้ DB แทบไม่พักและใช้ประมาณ 180–186 CU-hours/เดือนที่ขนาดเดียวกัน ตรวจ usage จริง, quota ที่เหลือ, idempotency และ timeout |
| หลุดข้อมูล Forestix หรือสิทธิ์ demo | ให้ D-011 ครอบคลุมข้อมูลและ evidence ใน DB, ไฟล์ และ artifact ตรวจ provenance และดู preview/production จาก session ที่ไม่มีสิทธิ์ ตรวจ D-008 เรื่อง tile imagery แบบ non-commercial หาก seed ใช้รหัสตั้งต้นเดียวสำหรับหลาย role ต้องแยกหรือเปลี่ยนรหัส role ที่มีสิทธิ์ก่อนแชร์ credential สาธารณะ |
| ความต่าง local กับ hosted runtime | Node local คือ v26.13.1 และ Docker engine ติดต่อไม่ได้ในตอนสำรวจ จึงต้องทดสอบด้วย Node LTS ที่ pin สำหรับ release และ Neon PostgreSQL 16 จริง ตรวจ connection limits, session/auth guard, SVG sanitizer, source tracing และอย่าวางข้อมูลถาวรใน filesystem ของฟังก์ชัน. [Vercel runtime filesystem](https://vercel.com/docs/functions/runtimes) |
| free tier, cold start และการกู้ข้อมูล | วัด latency งานจริงหลัง idle ติดตามโควตา Vercel/Neon กับพื้นที่ evidence/attachments และเตรียม snapshot/backup ก่อน migration Neon Free มี restore window สั้น และเอกสาร region ระบุ cleanup หลังโปรเจกต์ Free ไม่ active ตั้งแต่ 90 วัน. [Neon plans](https://neon.com/docs/introduction/plans), [Neon regions](https://neon.com/docs/introduction/regions) |
| การอนุมัติและ account ยังไม่ครบ | GitHub session ที่ตรวจได้ไม่ยืนยันสิทธิ์ repo และไม่มีหลักฐานพร้อม deploy ของ Vercel/Neon ให้ Claude เก็บหลักฐาน R-1, product consent และ SHA approval ก่อนเปิด production |
