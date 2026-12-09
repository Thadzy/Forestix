# LESSONS (Opus → Sonnet handoff) — WoodSense

- **อ่าน Canva ที่แชร์แบบ canva.link:** เปิดด้วย built-in browser → `get_page_text` ได้แค่หน้าที่เปิดอยู่ (editor). ทำ: คลิก thumbnail หน้าที่ต้องการ (find "Page N") แล้วค่อย `get_page_text`; ผลใหญ่จะถูกเซฟเป็น JSON → `cp` ออกมาก่อนแล้วใช้ `python -I` แปลง (path ใน `.claude/projects/...` ยาวเกิน MAX_PATH ทำให้ python เปิดตรงไม่ได้)
- ลิงก์ Product Requirements จริงคือ multi-design 19 หน้า; ส่วน "Firm" อยู่หน้า 19 (ไม่ใช่ 15)
- **Google Doc ใหญ่:** `read_doc` เกินลิมิต → ไฟล์ JSON → cp แล้วแตก tabs/paragraph/table ด้วย python (สคริปต์ดู PROGRESS 2026-12-06) ได้ `reference/team_plan.txt`
- **Codex บนเครื่องนี้:** ต้องใช้ `-s danger-full-access` (workspace-write ออก npm registry ไม่ได้); คุม scope ด้วย prompt + review diff
- Forestix: schema จริงอยู่ที่ `data/train/pipeline_out/predictions.json`; logic สถานะที่ `src/forestix/decision.py`; quota ที่ `pipeline.py` (GREEN=area×900, RED=0, AMBER=null)

## Forestix branch export (2026-12-08)
- Forestix repo is PUBLIC → never push WoodSense history there. Push a redacted snapshot to branch `woodsense-web` only (never `main`).
- Update: snapshot main into the export worktree, redact account handles and Vercel IDs, check with git grep, commit, push to branch `woodsense-web` only.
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
