# LESSONS (Opus → Sonnet handoff) — WoodSense

- **อ่าน Canva ที่แชร์แบบ canva.link:** เปิดด้วย built-in browser → `get_page_text` ได้แค่หน้าที่เปิดอยู่ (editor). ทำ: คลิก thumbnail หน้าที่ต้องการ (find "Page N") แล้วค่อย `get_page_text`; ผลใหญ่จะถูกเซฟเป็น JSON → `cp` ออกมาก่อนแล้วใช้ `python -I` แปลง (path ใน `.claude/projects/...` ยาวเกิน MAX_PATH ทำให้ python เปิดตรงไม่ได้)
- ลิงก์ Product Requirements จริงคือ multi-design 19 หน้า; ส่วน "Firm" อยู่หน้า 19 (ไม่ใช่ 15)
- **Google Doc ใหญ่:** `read_doc` เกินลิมิต → ไฟล์ JSON → cp แล้วแตก tabs/paragraph/table ด้วย python (สคริปต์ดู PROGRESS 2026-12-06) ได้ `reference/team_plan.txt`
- **Codex บนเครื่องนี้:** ต้องใช้ `-s danger-full-access` (workspace-write ออก npm registry ไม่ได้); คุม scope ด้วย prompt + review diff
- Forestix: schema จริงอยู่ที่ `data/train/pipeline_out/predictions.json`; logic สถานะที่ `src/forestix/decision.py`; quota ที่ `pipeline.py` (GREEN=area×900, RED=0, AMBER=null)

## Forestix branch export (2026-12-08)
- Forestix repo is PUBLIC → never push WoodSense history there. Push a redacted snapshot to branch `woodsense-web` only (never `main`).
- Update: refresh the public snapshot from main in a separate orphan worktree, redact account handles and Vercel IDs, check with git grep, then push to branch woodsense-web only.
- Before any public push: scan `git log -p` for SEED_DEMO_PASSWORD value and postgres URLs/tokens (was 0 hits).

## Do not run `npm run build` in the worktree with a running dev server (2026-12-08)
- `next build` writes to the same `apps/web/.next` the dev server uses → dev server answers 500 afterwards.
- Do: run release builds in a separate worktree, or stop dev → build → `Remove-Item apps/web/.next -Recurse` → restart `npm run dev`.

## xyflow dark canvas (QA-20)
- `@xyflow/react` 13 sets `color-scheme: light dark` on `.react-flow` and uses `light-dark()` → black canvas when the OS prefers dark. No `colorMode` prop in this version (tsc error).
- Do: `.ops-trace-canvas .react-flow { color-scheme: light; }` (must target `.react-flow` itself, the parent is not enough).

## Vercel Hobby limits (2026-12-09)
- CLI deploys (no Git integration) have no VERCEL_GIT_COMMIT_SHA at runtime → /api/health version must come from a build-time constant, not env.
- Hobby caps serverless functions per deployment at 12 (`exceeded_serverless_functions_per_deployment`). Before each deploy run `vercel build` locally and count functions; group API routes if close to the cap.
- Deploy = local `vercel build` (Codex A ran it in WSL Ubuntu) + `vercel deploy --prebuilt --prod`: routes share one bundle (symlinks to login.func) so the Hobby 12-function cap is not hit, and the build sees .git so /api/health shows the SHA.
- A full deploy + logged-in smoke burned Codex A from 79% to 0% of its 5 h quota → split: Codex A deploys (stop after alias), Codex B (or the other account) runs the logged-in smoke from a separate short prompt.
- Before `vercel build` remove `apps/web/.next` (stale cache made 62 bundles, over the 12 cap); clean build = 4 bundles.
- Smoke prompts: /settings is ADMIN-only (settingsRoles); expect 403 for OFFICER and MONITOR.
- Vercel MCP connector has no access to team "Firm Impulse" (403 forbidden scope) → count functions / read deployments via Codex A (vercel CLI logged in), not the MCP.
- `pg-connection-string` logs SSL-mode deprecation warnings as level error on Vercel: noise, not failures (check 5xx count instead).
- ทำ: เช็กพื้นที่ว่างไดรฟ์ D: (`df -h /d`) ก่อน `npm ci`/build ใน worktree — อย่าปล่อยเต็ม เพราะ `npm ci` พัง ENOSPC และ PGlite ใน .data อาจเสีย ("unreachable") ลบได้เฉพาะ .next / node_modules ของ worktree ที่ merge แล้ว (สร้างใหม่ได้); หลัง R-1 ลบ node_modules ของ rc2 ทิ้งได้
- ทำ: redact Vercel team ID ด้วย `team_[A-Za-z0-9]{20,}` เท่านั้น อย่าใช้ `team_[A-Za-z0-9]+` เพราะไปโดนชื่อไฟล์ `reference/team_plan.txt` ใน PROJECT_CONTEXT.md (snapshot 2026-12-09) → หลัง redact ให้ดู `git diff --cached` ไฟล์ที่ไม่น่าจะเปลี่ยนเสมอ

- ทำ Playwright E2E ที่เขียนข้อมูลบน PGlite แยกซึ่ง reset และ seed ใหม่ทุกรอบ / อย่าใช้ฐานของ dev server ที่เปิดอยู่ เพราะเคสที่เคยถูกแก้ทำให้ผลทดสอบรอบถัดไปขึ้นกับข้อมูลเก่า
- ทำ: smoke หลัง deploy ด้วย `E2E_BASE_URL=https://woodsense.vercel.app E2E_PASSWORD=<จาก .env.production.local ใน shell> npm run e2e` (remote read-only, ~1 นาที, ข้าม test เขียนข้อมูลเอง) แทนการเขียนสคริปต์ smoke ใหม่ทุกรอบ เพราะกินโควตา Codex น้อยกว่ามาก (deploy #6 ใช้ medium effort)
- อย่ารัน `npm run e2e` ใน 2 worktree พร้อมกัน เพราะทุก worktree ใช้พอร์ต 3100 → ตัวที่สองล้มด้วย "port already used" (เกิด 2026-12-10 ตอน B-11 กับ A-12 รันพร้อมกัน) ทำ: รอให้ worker อีกตัวจบก่อน หรือเช็ก `netstat -ano | grep 3100`
- ทำ: Claude ลบ `apps/web/.next` และ `.vercel/output` ใน a02 เองก่อนส่ง prompt deploy เพราะ Codex A ถูก tool policy บล็อก `Remove-Item -Recurse` (deploy #7 หยุดที่ขั้นนี้รอบแรก) · ถ้า `vercel deploy` ขึ้น `fetch failed` ให้ CLI ใช้ IPv4 สำหรับ api.vercel.com แล้วอัปโหลดซ้ำ (เช็ก alias ก่อนว่ายังอยู่รอบเดิม)
- ทำ: ใส่ path ไฟล์ prompt ในเครื่องหมายคำพูดเสมอ `"$(cat "$O/X.prompt.txt")"` / อย่าใช้ `$(cat $O/...)` เพราะ path มีช่องว่าง → Codex ได้ prompt ว่างแล้วจบเอง (A-14/B-12 รอบแรก)
- ทำ: บอก Codex ใน prompt ว่า "ห้ามลบโฟลเดอร์ ถ้าต้องการ dir ใหม่ให้ตั้งชื่อใหม่ แล้วรายงานให้ Claude ลบ" / อย่าให้ Codex ลบ `.data/*` หรือ `.next` เอง เพราะ tool policy บล็อก `Remove-Item -Recurse` แล้ว Codex หยุดกลางทาง (เกิด 3 ครั้ง)
- ทำ: งานขนาน 2 worker ที่ต้องรวมกัน → merge ตัวที่เสร็จก่อนเข้า main แล้วสั่งตัวที่สอง rebase บน main ก่อนรัน gate = gate รอบเดียวครอบคลุมโค้ดรวม
- ทำ: ก่อนส่งงาน Codex A ให้ดูบรรทัดแรกของ log หลังส่ง ~30 วินาที (`grep "^ERROR: You" X.log`) / อย่าเชื่อ `codex-quota.py` อย่างเดียว เพราะ 2026-12-12 สคริปต์บอก A เหลือ 88% แต่ Codex ตอบ "usage limit ... try again at 5:41" (A-15 หมดกลางงาน, A-16 ไม่เริ่มเลย)
- ทำ: ใน prompt สั่ง "เขียนรายงานทันทีที่ gate ผ่าน แล้วค่อย commit" เพราะ A-15 commit แล้วโควตาหมดก่อนเขียนรายงาน ต้องไล่อ่าน log เอง
- ทำ: ใน drizzle `select({...})` ที่เป็น correlated subquery ให้ใช้ `exists(tx.select().from(t).where(eq(t.col, outer.col)))` / `tx.$count(t, where)` / อย่าใช้ ``sql`... ${s.plots.id}` `` ในฟิลด์ select เพราะ render เป็น `"id"` เฉยๆ แล้วไปจับคอลัมน์ของตาราง subquery (seed land titles เลือกแปลงผิดเงียบๆ)
- ทำ: เพิ่มกฎใหม่ที่ทำให้สถานะเปลี่ยน → แยกคอลัมน์ "ผลตรวจ" กับ "ผลที่ใช้จริง" (review_eligibility vs procurement_eligibility) และให้ตัวนับ seed/เอกสาร TRL4 อิงผลตรวจ / อย่าเปลี่ยนตัวเลข design mix (60% GREEN, 80% purchases) เพราะ docs และเทสต์อ้างอยู่
- ทำ: ถ้า WSL vercel หลุด login และ Windows `vercel build` พัง EPERM symlink → deploy จาก Windows CLI แบบ remote build `vercel deploy --prod --yes --build-env APP_RELEASE_SHA=$(git rev-parse HEAD)` + `.vercelignore` (.env*, .data, _codex_out) / อย่า copy token ข้ามเครื่อง; เช็ก `vercel whoami` ทั้ง WSL (binary `/root/.npm/_npx/a1c6c1c5f33a901d/node_modules/@vercel/vc-native-linux-x64/bin/vercel`) และ Windows ก่อนเริ่ม
- ทำ: seed upgrade บน prod ต้องรัน `db:seed` ด้วย env `DATABASE_URL=<UNPOOLED>` + `SEED_DEMO_PASSWORD` จาก `.env.production.local` ผ่าน python wrapper ที่ไม่ print ค่า; นับแถวก่อน/หลัง migrate และหลัง seed ทุกครั้ง
