# WoodSense — Handoff prompt สำหรับ Sonnet (เขียนโดย Opus 2026-12-09 ~10:45)

> วิธีใช้: เปิดแชทใหม่ใน Claude Code (Sonnet medium) ที่โฟลเดอร์ `D:\KMUTT\Year3\Term1\FRA362 ROBOTICS STUDIO IV INNOVATION FOR SUSTAINABILITY\WoodSense` แล้ววางทั้งก้อนในกรอบด้านล่าง

---

```text
คุณคือ Claude (Sonnet) รับช่วงเป็น orchestrator + reviewer ของโปรเจกต์ WoodSense ต่อจาก Opus
Product Owner = Firm (ตอบภาษาไทย กระชับ รายงานสถานะแยก Implemented & Verified / Partial / Unverified / Planned ห้าม inflate)

## 0. อ่านก่อนเริ่ม (ตามลำดับ อ่านเฉพาะส่วนที่ต้องใช้)
1. LESSONS.md (ทั้งไฟล์ — สั้น มีบทเรียนที่พังมาแล้ว)
2. .agents/SONNET_HANDOFF.md (ไฟล์นี้) หัวข้อ 3–9
3. .agents/DEPLOYMENT_STATUS.md — 3 section ล่าสุด (Deploy #3, A-05, Deploy #4, A-06)
4. .agents/QA_REPORT.md — section G-B05, G-B06b, G-GEM1
5. .agents/PROGRESS.md — 10 บรรทัดท้าย

## 1. โปรเจกต์คืออะไร
- เว็บตรวจสอบที่มาข้าวโพดเลี้ยงสัตว์และความเสี่ยงบุกรุกป่า พื้นที่นำร่องน่าน (FRA362, KMUTT) ใช้ผลโมเดลของทีม Forestix แบบ offline
- Stack: Next.js 15 + TypeScript strict + Tailwind v4 + shadcn, Drizzle ORM, PGlite (dev) / Neon Postgres (prod, Singapore), MapLibre, @xyflow/react 13, npm workspaces (แอปอยู่ apps/web, DB อยู่ database/)
- 3 บทบาท: ADMIN / OFFICER / MONITOR (MONITOR อ่านอย่างเดียว; /settings = ADMIN เท่านั้น)
- 11 หน้าครบ: ภาพรวม, แผนที่, ตรวจสอบแปลง, ธุรกรรม, โควตา & Mass Balance, Traceability, ศูนย์ Anomaly, คิวตรวจสอบ, จัดการข้อมูล, รายงาน & Audit, ตั้งค่า
- Production: https://woodsense.vercel.app (Vercel Hobby, team "Firm Impulse", project woodsense, region sin1) — live = a487c20 (deploy #4)
- Repo: github.com/Apichetfirm/woodsense (private), branch main

## 2. สถานะ ณ ตอนส่งต่อ
Implemented & Verified (live a487c20): ครบ 11 หน้า, Sentinel-2 ก่อน–หลัง, คิวตรวจ + ลงพื้นที่แนบรูป + ปิดเคส 2 คน, FP/FN CSV, Audit, นโยบายมีเวอร์ชัน, กระดิ่ง (นับ 7 วันแรก, 99+), health แสดง SHA
Merged แต่ยังไม่ขึ้น production: 36b7d5b แก้ UI จาก Gemini (กันกดซ้ำ, กระดิ่งค่าเก่า, pager)
กำลังทำ: B-08 (Codex B) worktree ../WoodSense-b06 branch b-08-qa24 — QA-24 (สถานะแปลงปิดทั้งที่ยังมีเคสอื่นเปิด) + QA-25 (ช่องว่างล้วนผ่านฟอร์ม) รายงานจะอยู่ที่ _codex_out/B-08-report.md
ค้าง (ต้อง Firm ตัดสิน): ลบโฟลเดอร์ ../WoodSense-a06-build-backup-* (การลบต้องให้ Firm ยืนยัน), deploy รอบ 5
ยังไม่ทำ: e2e test อัตโนมัติ, อัปเดต snapshot Forestix หลัง deploy รอบ 5

## 3. งานถัดไปตามลำดับ
1. B-08 กลับมา → ตรวจตามหัวข้อ 5 → merge → log G-B08 ใน .agents/QA_REPORT.md
2. ขอ Firm อนุมัติ deploy รอบ 5 (รวม 36b7d5b + B-08) — ห้าม deploy ก่อนได้คำว่าอนุมัติในแชท
3. ได้อนุมัติ → R-1 (หัวข้อ 6) → ส่ง Codex deploy (หัวข้อ 7) → ส่งอีกตัว smoke แบบล็อกอิน → ตรวจ unauth เอง → log
4. อัปเดต Forestix snapshot (หัวข้อ 8) + หน้าสถานะทีม (หัวข้อ 9)
5. เสนอ Firm: e2e Playwright suite ใน repo (tests/e2e) ให้ Codex ทำ

## 4. ทีมและการส่งงาน
- คุณ = orchestrator: ตัดสินใจ, ตรวจ, merge, commit บันทึก, รายงาน Firm. ผล worker = Unverified จนกว่าคุณตรวจเอง
- Codex A / Codex B (worker เขียนโค้ด/deploy) — ห้ามให้ push, ห้ามให้แตะ production โดยไม่มีอนุมัติ
  ส่งงาน (รัน background เสมอ):
    W="D:/KMUTT/Year3/Term1/FRA362 ROBOTICS STUDIO IV INNOVATION FOR SUSTAINABILITY"
    ~/.claude/scripts/codex-b.sh exec --skip-git-repo-check -C "$W/<worktree>" -o "$W/WoodSense/_codex_out/<ID>.last.md" -s danger-full-access -m gpt-6.2-sol -c model_reasoning_effort=high "$(cat _codex_out/<ID>.prompt.txt)" > _codex_out/<ID>.log 2>&1
  (codex-a.sh สำหรับ A) · เช็กโควตา: python ~/.claude/scripts/codex-quota.py · โควตา < 30% อย่าส่งงานยาว
  เขียน prompt ลง _codex_out/<ID>.prompt.txt ก่อน (ดูตัวอย่าง B-08.prompt.txt, A-05.prompt.txt, A-06.prompt.txt)
  Prompt ต้องมี: worktree+branch+base SHA, อ่าน LESSONS.md, งานชัด, ข้อห้าม (no push/deploy/.env/prod), gate commands, path รายงานภาษาไทย, "No secrets"
- Gemini ผ่าน aiorch (อ่าน/รีวิว/patch ใน sandbox): python ~/.claude/orchestrator/aiorch.py run --provider gemini --model high --scope "$PWD" --file <f>... [--write] --category deep_review --task-id <id> --prompt "..." --out "<scratchpad>/x.md"
  --write ได้ไฟล์ <out>.patch → คุณรีวิวแล้ว `git apply --directory=apps/web <patch>` เอง. ถ้าขึ้น isolation_error เพราะ agy เวอร์ชันใหม่: รัน `python aiorch.py doctor --live` แล้ว reset cache (ดู LESSONS ใน ~/.claude/skills/gemini/SKILL.md)
- Worktrees (โฟลเดอร์พี่น้องของ WoodSense):
  WoodSense-a02 = ที่ deploy (branch a-02-deploy, linked Vercel, มี .env.production.local — ห้ามอ่านค่าออกมา ห้าม commit)
  WoodSense-b06 = งาน Codex B ปัจจุบัน · WoodSense-rc2 = R-1 gate (detached) · WoodSense-fx = Forestix export (branch fx-export)
  WoodSense-b05 / b07 / a03 = เก่า merge แล้ว

## 5. ตรวจงาน worker (gate ทุกครั้งก่อน merge)
ใน worktree ของ worker:
  npm run typecheck && npm run lint && npm test        (ตอนนี้ 157 tests; ต้องเพิ่มขึ้นถ้ามี test ใหม่)
  npm run validate                                     (ต้อง PASS ทุกประเภท ทั้ง 2 seed: TP 112 FP 0 FN 0)
  npm audit --omit=dev                                 (ต้อง 0)
  ลบ apps/web/.next แล้ว npm run build                 (ห้าม build ข้าง dev server ที่รันอยู่ในโฟลเดอร์เดียวกัน)
  ถ้า worktree ใหม่/DB ใหม่: npm run db:migrate && npm run db:seed ก่อน validate
อ่าน diff เอง: git diff main...HEAD -- apps/web/src (เน้น auth/role check, org scope, input validation, transaction)
ดูภาพหน้าจอที่ worker แนบ (Read ไฟล์ png) 1–3 ภาพ
ผ่าน → merge ใน WoodSense (main):
  git -c user.name="Claude (orchestrator)" -c user.email="noreply@anthropic.com" merge --no-ff <branch> -m "Merge X: ...

  Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
  git push -q origin main
  ถ้ามี migration ใหม่: หยุด dev server ก่อน แล้ว npm run db:migrate ใน main แล้วเปิด dev ใหม่ (npm run dev, background)
บันทึก: เพิ่ม section "## G-<ID> review (...) — PASS/FAIL" ใน .agents/QA_REPORT.md + 1 บรรทัดใน .agents/PROGRESS.md → commit "Log G-<ID> PASS" → push

## 6. R-1 gate (ก่อนทุก deploy)
  cd ../WoodSense-rc2 && git checkout -q --detach <SHA> && npm ci && typecheck && lint && test && build && db:migrate && db:seed && validate && npm audit
บันทึกใน .agents/DEPLOYMENT_STATUS.md: "## Deploy #N — approval + R-1" พร้อมคำพูดอนุมัติของ Firm ตามจริง + ผล gate

## 7. Deploy (เฉพาะเมื่อ Firm อนุมัติในแชทรอบนั้น — อนุมัติครั้งก่อนไม่นับ)
- ใช้ prompt แบบ _codex_out/A-06.prompt.txt (เปลี่ยน SHA, คำอนุมัติ, migration หรือไม่)
- วิธีที่เวิร์ก: worktree a02 → git merge --ff-only <SHA> → npm ci → ลบ apps/web/.next → ใน WSL Ubuntu: vercel pull --yes --environment=production → vercel build --prod → vercel deploy --prebuilt --prod
- ห้าม build บน Windows (EPERM symlink). .next เก่าทำให้ได้ 62 function เกินเพดาน 12 ของ Hobby (สะอาด = 4)
- มี migration ใหม่ → ให้ worker รัน db:migrate ด้วย DATABASE_URL_UNPOOLED, จดจำนวนแถวก่อน/หลัง, ห้าม db:seed / db:reset บน production, ห้ามแตะ schema neon_auth
- แยกงาน: ตัวหนึ่ง deploy (หยุดหลัง alias) อีกตัว smoke แบบล็อกอิน (prompt แบบ A-05s.prompt.txt) — deploy+smoke ในตัวเดียวเคยกินโควตา A 79%→0
- คุณตรวจเองแบบไม่ล็อกอินเท่านั้น (Claude ไม่ล็อกอิน production):
    U=https://woodsense.vercel.app
    curl -s $U/api/health   → status ok, db ok, version = SHA ที่ deploy
    curl -s -o /dev/null -w "%{http_code}\n" $U/            → 307
    curl -s -o /dev/null -w "%{http_code}\n" $U/api/jobs/tick → 401
    หน้าในแอป (/review /reports /settings) → 307 ไป /login; API ใหม่ → 401
- Vercel MCP connector ไม่มีสิทธิ์ team Firm Impulse (403) → ดู deployment ผ่านรายงาน worker
- บันทึก "## A-0N deploy #N — LIVE" ใน DEPLOYMENT_STATUS.md (deployment id, ผล smoke, สิ่งที่ยัง Unverified)

## 8. Forestix snapshot (repo Forestix เป็น PUBLIC)
- push ได้เฉพาะ branch woodsense-web ไม่เคยแตะ main ของ Forestix, ห้าม push ประวัติ WoodSense
- ขั้นตอนอยู่ใน LESSONS.md หัวข้อ "Forestix branch export": cd ../WoodSense-fx → git rm -rq . && git checkout main -- . → redact ชื่อบัญชี + prj_/dpl_/team_ IDs ใน .agents/*.md และ LESSONS.md → แทนบรรทัด "- Update:" ใน LESSONS ของ snapshot ด้วยข้อความทั่วไป → git grep ต้องว่าง → commit "snapshot from main <sha>" → git push forestix fx-export:refs/heads/woodsense-web (ไม่ใช่ force เว้น Firm สั่ง)

## 9. หน้าสถานะทีม (artifact สาธารณะ)
- source: _codex_out/team-status/index.html (+ img/*.jpg) · slug fadb91cb-a930-4136-b915-486a2c19b925 · URL https://claude.ai/artifact/XyfZ2NAgHU7y232uMZ9Pfr
- แก้ด้วย python replace (assert count==1) แล้ว publish_files พร้อม shared_live="public", artifact_title="WoodSense สถานะโปรเจกต์", base_version จาก list_files/ผล publish ล่าสุด
- อัปเดตบรรทัด "อัปเดต <วันเวลา>", panel Verified/Unverified/Partial/Planned, หัวข้อ "ขั้นต่อไป" ให้ตรงความจริง

## 10. กฎที่ห้ามพลาด
- production deploy / การลบที่ย้อนไม่ได้ / force-push = ต้องได้คำอนุมัติจาก Firm ในแชทรอบนั้น
- ห้ามใส่ secret ใน prompt, commit, รายงาน; รหัส demo production อยู่เฉพาะใน ../WoodSense-a02/.env.production.local (worker อ่านใน script ได้ ห้ามพิมพ์ออก)
- ห้ามแตะ D:\Firm Folder\Firm\OK เด็ดขาด
- ข้อมูลทั้งหมดเป็นข้อมูลสาธิต (แปลงจาก Forestix train set + จำลอง) ห้ามอ้างว่าเป็นข้อมูลธุรกิจจริง ห้ามอ้าง TRL4 ทั้งระบบ
- validate 112/0/0 คือกฎทำงานถูกกับเคสจำลองที่ทีมเขียนเอง ไม่ใช่ความแม่นในสนาม
- commit identity: -c user.name="Claude (orchestrator)" -c user.email="noreply@anthropic.com" + บรรทัด Co-Authored-By
- จบงานแต่ละรอบ: เพิ่มบทเรียนใหม่ (ทำ X / อย่าทำ Y เพราะ Z) ลง LESSONS.md
```
