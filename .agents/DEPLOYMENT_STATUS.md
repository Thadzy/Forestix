# DEPLOYMENT_STATUS
- Environment: not deployed
- Gates before production: R-1 release gate (Claude) · Product Owner approval (D-013) · Forestix team consent to publish train outputs (D-011)

## A-01 result (2026-12-06) — reviewed by Claude
- Recommendation: Vercel Hobby (Next.js) + Neon Free Postgres; cron via Vercel cron/Schedules → `/api/jobs/tick`; alt: Render + Neon if upload body > 4.5 MB needed.
- Verified by Claude via Vercel connector: a Vercel account/team exists (Hobby scope `[REDACTED]`). Neon not yet provisioned (needs Firm to add the Neon integration / accept terms).
- Design impact for Codex B: keep request bodies ≤ 4 MB (GeoJSON import limit 4 MB on hosted build), job processing must work without long-lived workers (already: `after()` + tick).

## Product Owner approvals (Firm, in chat 2026-12-06)
- D-011 Forestix team consent to publish train outputs: **APPROVED** ("ใช่ อนุมัติ")
- D-013 Production deploy: **APPROVED** ("อนุมัติ") — applies to the release candidate that passes R-1; Claude records release SHA here before A-02.
- Neon integration + Git repo location: Firm acknowledged ("ok") — Firm performs the Neon consent step and states repo location/visibility when A-02 starts.

## Neon provisioned by Firm (2026-12-07)
- Vercel team "Firm Impulse" (Hobby), Vercel user shown as [REDACTED]… (NOTE: differs from the account Claude's Vercel connector sees, `[REDACTED]`). Deploy must use the team that owns the DB.
- Neon store `woodsense-db` (Neon ID [REDACTED]), region Singapore, Free plan, Managed Better Auth OFF (requested). Not yet connected to a Vercel project.
- Plan: Codex A creates Vercel project `woodsense` in team "Firm Impulse", functions region `sin1`, connects `woodsense-db` (provides DATABASE_URL / DATABASE_URL_UNPOOLED); migrations use UNPOOLED.

## Repository (2026-12-07)
- Firm chose: private repo now, Forestix branch later when Thadzy grants access.
- Created https://github.com/Apichetfirm/woodsense (private). `main` pushed by Claude after secret scan (only .env.example tracked).
- Only Claude pushes `main` after review/merge. Codex agents still never push.
- Later (needs Thadzy collaborator access): push to `Thadzy/Forestix` branch `woodsense-web`, never `main`.
- 2026-12-08 Claude: Thadzy granted Firm push access. Pushed redacted single-commit snapshot of main 19ab6b1 to github.com/Thadzy/Forestix branch `woodsense-web` (c3c5827). Forestix main untouched.

## R-1 release gate (Claude, 2026-12-08 03:25) — PASS
- Release candidate: main @ 310d6f1 (A-03 merged + unslop pass + QA-20 fix).
- Evidence: typecheck ok, lint ok, `npm test` 116/116, `npm run build` ok, `npm run validate` 112 TP / 0 FP / 0 FN on both seeds; browser pass G-A03 (QA_REPORT).
- D-013 approval applies to this SHA. A-02 dispatched to Codex A with prompt _codex_out/A-02.prompt.txt (MVP scope; review/reports/settings pages not in MVP).

## A-02 MVP deploy (Codex A, 2026-12-08 03:49) — LIVE, accepted by Claude with follow-ups
- URL: https://woodsense.vercel.app · Vercel team Firm Impulse, project `woodsense` (prj_[REDACTED]), deployment dpl_[REDACTED], region sin1, source 310d6f1 + f7eed45 (vercel.json cron only).
- DB: Neon woodsense-db (Singapore). `neon_auth` schema (Neon-managed) left untouched; WoodSense migrated into empty `public` (6 migrations) and seeded (4 users, 200 plots, 1,000 transactions, 174 cases, 93 evidence files).
- Env names set: DATABASE_URL, DATABASE_URL_UNPOOLED, SESSION_SECRET, CRON_SECRET, SEED_DEMO_PASSWORD, FORESTIX_MODE=OFFLINE, DEMO_SHOW_PASSWORD=false, NODE_ENV, APP_BASE_URL. Values only in ../WoodSense-a02/.env.production.local (gitignored).
- Smoke (Codex A, Chrome): 4 demo logins OK, officer pages 200, monitor POST 403, evidence SVG renders, /api/health ok. Claude re-checked without login: / → 307 /login, 4 demo accounts listed, /api/health db ok + 93 predictions, unauthenticated API 401, CSP + HSTS headers present, served from sin1.
- Claude did not log in on production (no test-credential entry on a production host); logged-in checks rest on Codex A's report.
- Follow-ups (B-06): Vercel Cron calls GET but /api/jobs/tick only handles POST → 405 (jobs still run via after(); add GET with the same Bearer check, then a new RC needs D-013 approval); /api/health version "unknown" (read VERCEL_GIT_COMMIT_SHA); npm audit: drizzle-orm, postcss (high), next (moderate) to assess.

## Deploy #2 — R-1 PASS + approval (2026-12-09 ~01:10)
- Product Owner approval: Firm in chat 2026-12-09 "อนุมัติ deploy" (for B-07 + B-06a release).
- Release candidate: main @ 1f4f92a. R-1 by Claude in clean worktree ../WoodSense-rc2 (`npm ci`): typecheck ok, lint ok, 126/126 tests, build ok, migrate + seed ok, validate 112/0/0 both seeds.
- A-04 dispatched to Codex A (prompt _codex_out/A-04.prompt.txt): ff ../WoodSense-a02 to 1f4f92a, Neon migrate (0006) + seed (phone update), vercel deploy --prod, smoke tests.

## A-04 deploy #2 (Codex A, 2026-12-09 01:02) — LIVE, accepted by Claude
- Production deployment dpl_[REDACTED] = 1f4f92a (Vercel gitCommitSha). Neon: migration 0006 applied (ledger 7), seed v4 updated 120 synthetic phones; users/plots/transactions/cases/farmers counts unchanged.
- Smoke (Codex A, logged in): officer pages 200; phone 08x-xxx-xxxx + จำลอง and Thai district on NAN-MC-0001; Sentinel-2 tab on NAN-MC-0009 cold 4.5 s, cached 142 ms, PNG via our API, 0 browser requests to Planetary Computer; monitor writes 403; cron GET 401 without Bearer, 200 with. 0 HTTP 5xx in 170 invocations (12 log lines are pg-connection-string SSL-mode deprecation warnings).
- Claude re-check without login: /api/health ok, / → 307, cron GET 401, imagery API 401 unauthenticated.
- Open: /api/health version "unavailable" (CLI deploys without Git integration get no VERCEL_GIT_COMMIT_SHA) → write the SHA into a build-time constant in B-06b. Codex A tried two extra deploys with per-deployment env; both failed with `exceeded_serverless_functions_per_deployment` (Hobby limit 12) and never got the alias. RISK for B-05: more API routes may hit the Hobby 12-function limit → check function count in `vercel build` output before deploy #3.

## Deploy #3 — approval (2026-12-09 ~01:58)
- Product Owner approval: Firm in chat 2026-12-09 "อนุมัติ deploy" (for B-05 release, after G-B05 PASS).
- Release candidate: main @ 722b436 (B-05 merge 7133745 + QA log). R-1 by Claude in ../WoodSense-rc2.
- A-05 prompt: _codex_out/A-05.prompt.txt — function-count gate (Hobby 12) before DB; Neon migrate 0007 only (no seed); one two-person close on demo data as smoke.
- R-1 PASS (Claude, ../WoodSense-rc2 @ 722b436, npm ci): typecheck ok, lint ok, 152/152 tests, build ok (BUILD_ID 02:00), migrate + seed ok, validate PASS both seeds. A-05 dispatched.

## A-05 deploy #3 (Codex A, 2026-12-09 ~02:18) — LIVE; logged-in smoke pending
- Production deployment dpl_[REDACTED] = 722b436, built locally (`vercel build` via WSL) and deployed `--prebuilt`; READY, aliased to woodsense.vercel.app. Routes share one bundle (symlinks to login.func) → no Hobby function-cap error.
- Neon: migration 0007 applied (ledger 7 → 8). Row counts unchanged: users 4, plots 200, transactions 1000, anomaly_cases 174, farmers 120, system_settings 3; case_decisions 0, field_visits 0.
- Codex A hit its usage limit (reset 05:57) before the logged-in smoke and report.
- Claude check without login (02:20): / → 307 /login, /login 200, /review /reports /settings → 307 /login; /api/health ok, db ok, version 722b436 (prebuilt build has git → health version issue resolved for this deploy); review/report/policy APIs and cron → 401 without auth.
- Logged-in smoke + one two-person close dispatched to Codex B (A-05s).
- A-05s logged-in smoke (Codex B, 02:22–02:24, report _codex_out/A-05s-report.md) — PASS, accepted by Claude: officer pages 200 with no JS errors; Sentinel-2 on case page 2 images; two-person close on CASE-0254f48f (NAN-PUA-0044, outcome NO_ENCROACHMENT, label FP): self-confirm 403, officer2 confirm 200, eligibility → รับซื้อได้, audit rows present; photo 200 image/png private no-store, bytes match; feedback CSV 200 with the row; monitor /settings + policy POST + visit POST → 403; admin /settings shows policy v1 900 kg/ไร่ NDVI 0.20 and 4 users; bell count 85. officer1 /settings 403 is by design (settingsRoles = ADMIN; Claude's prompt expected 200 by mistake).
- Note: production demo data now has one closed test case (CASE-0254f48f) by design.

## Deploy #4 — approval + R-1 (2026-12-09 ~02:50)
- Product Owner approval: Firm in chat 2026-12-09 "อนุมัติ deploy รอบ 4" (B-06b release).
- Release candidate main @ a487c20. R-1 by Claude in ../WoodSense-rc2 (`npm ci`): typecheck ok, lint ok, 157/157 tests, build ok, migrate + seed ok, validate PASS both seeds, npm audit 0. No new migration.
- A-06 dispatched to Codex B (Codex A at 0% until 05:57): prebuilt deploy via WSL, no DB changes, short smoke.

## A-06 deploy #4 (Codex B, 2026-12-09) — LIVE, accepted by Claude
- Production dpl_[REDACTED] = a487c20, READY, aliased woodsense.vercel.app; prebuilt via WSL, 4 function bundles (cap 12). No DB changes.
- Smoke (Codex B): / 307, health ok version a487c20, cron 401, officer1 /review 200, alerts count 84 (all within 7 days), monitor /settings 403. Claude re-check 10:33: health ok + version a487c20, / 307, cron 401.
- Note: first build reused stale .next/cache → 62 bundles; Codex B moved artifacts to ../WoodSense-a06-build-backup-* and rebuilt clean (delete folder later). WSL DNS to Vercel API failed once; CLI-only IP pin with TLS verification kept.
- Not in production: Gemini review fixes 36b7d5b (merged after a487c20).

## Deploy #5 — approval + R-1 (2026-12-09 ~13:55)
- Product Owner approval: Firm in chat 2026-12-09 "อนุมัติ" (answering "อนุมัติ deploy รอบ 5 ที่ SHA 00c3345 ไหมครับ?").
- Release candidate main @ 00c3345 = a487c20 + Gemini UI fixes 36b7d5b + B-08 (QA-24 plot status stays open while other cases are open, QA-25 whitespace-only input blocked). No new migration (ledger stays 8).
- R-1 by Claude in ../WoodSense-rc2 (`npm ci`): typecheck ok, lint ok, 158/158 tests, build ok (43 pages), migrate + seed ok, validate PASS both seeds (112/0/0), npm audit 0.
- Incident: drive D: hit 0 bytes free during rc2 `npm ci` (ENOSPC). Freed regenerable build output only (.next in a03/b05/b06/b07/a02/rc2, node_modules in a03/b07/b06/rc2); D: now ~2.7 GB free. rc2 `.data` was rebuilt after the failed run. Main's local `.data/pglite` may also be damaged (npm run validate in main failed with "unreachable" while rc2 passed) — dev-only, not production.
- A-07 (deploy, Codex B) and A-07s (logged-in smoke, Codex A) dispatched.

## A-07 deploy #5 (Codex B, 2026-12-09) — LIVE, accepted by Claude
- Production dpl_[REDACTED] = 00c3345, READY, aliased woodsense.vercel.app; prebuilt via WSL, 4 function bundles (cap 12). No DB changes. Claude re-check 14:07: health ok + db ok + version 00c3345, / 307, cron 401.
- A-07s logged-in smoke (Codex A, report _codex_out/A-07s-report.md): PASS 5 / PARTIAL 1 / FAIL 0. officer1 pages 200 and /settings 403 (by design); bell 84, clears after visiting /review (Gemini fix); CASE-0254f48f CLOSED; QA-25 whitespace-only note and reason blocked with 0 write requests; monitor /settings, policy POST, visits POST all 403; admin /settings policy v1 + 4 users.
- Unverified: QA-24 plot-level investigation_status is not shown in the UI (plot NAN-PUA-0044 lists CASE-0254f48f CLOSED and CASE-38a48827 NEW together; the fix itself is covered by the service test and code review only); "99+" display not seen in production data (84 items).
- Housekeeping: drive D: was full during this deploy; ~../WoodSense-a06-build-backup-* (0.42 GB) still waits for Firm's delete confirmation.

## Deploy #6 — approval (2026-12-10)
- Product Owner approval: Firm in chat 2026-12-10 "อนุมัติ deploy" (answering "อนุมัติ deploy รอบ 6 ที่ SHA cba81ed ไหมครับ?").
- Release candidate main @ cba81ed = 00c3345 + B-09 (Playwright e2e, test-only) + A-10 (review fixes R01–R04). No new migration.
- R-1 PASS (Claude, ../WoodSense-rc2 @ cba81ed, npm ci): typecheck ok, lint ok, 161/161 tests, build ok (43 pages), migrate + seed ok, validate PASS both seeds 112/0/0, npm audit 0. A-11 (deploy) dispatched.

## A-11 deploy #6 (Codex B, 2026-12-10) — LIVE, accepted by Claude
- Production dpl_[REDACTED] = cba81ed, READY, aliased woodsense.vercel.app; prebuilt via WSL, 4 function bundles (cap 12). No DB changes.
- Claude check without login: health ok + db ok + version cba81ed, / 307, cron 401, /api/review/alerts 401.
- A-11s smoke (Codex A, report _codex_out/A-11s-report.md): e2e suite in remote read-only mode against production — 11 PASS / 4 SKIP / 0 FAIL in 49 s (login 4 roles, unauth redirect + 401, officer1 all main pages no browser errors, /settings 403/403/200, monitor write controls hidden, alert bell). Skipped by design: logout (revokes the server session), two-person close + QA-24, QA-25, monitor POST 403 — these are covered locally (15/15) only.
- Unverified on production: R01–R04 behaviour (needs write actions; covered by vitest + local e2e). Decisions recorded before A-10 are not recomputed.

## Deploy #7 — approval + R-1 (2026-12-10)
- Product Owner approval: Firm in chat 2026-12-10 "อนุมัติ deploy รอบ 7" (given while the combined gate was running; Claude deployed only after the gate passed).
- Release candidate main @ 565b916 = cba81ed + B-11 + A-12. NEW migration 0008 (stock_ledger append-only trigger; ledger 8 → 9). R-1 = combined gate in ../WoodSense-rc2 (see G-B11 + G-A12): all PASS incl. e2e 15/15.
- A-13 (Codex A): migrate Neon first, then prebuilt deploy.

## A-13 deploy #7 (Codex A, 2026-12-10) — LIVE, accepted by Claude
- First run stopped before any DB/Vercel step: Codex tool policy blocked `Remove-Item` of a02 build dirs. Claude removed apps/web/.next and .vercel/output in a02, then resumed.
- Neon: migrate via unpooled URL, ledger 8 → 9 (0008_stock_ledger_append_only), trigger confirmed in pg_trigger (BEFORE UPDATE OR DELETE on public.stock_ledger). Counts unchanged before/after: users 4, plots 200, transactions 1000, stock_ledger 1256, anomaly_cases 174, case_decisions 1, field_visits 1, system_settings 3.
- Vercel: dpl_[REDACTED] = 2fa3286, READY, aliased woodsense.vercel.app, 4 function bundles. One `fetch failed` on upload; CLI-only IPv4 for api.vercel.com fixed it (alias stayed on deploy #6 until then).
- Claude check without login: health ok + db ok + version 2fa3286, / 307, cron 401, /api/reports/audit 401.
- A-13s production e2e (read-only): 11 PASS / 4 SKIP / 0 FAIL in 44 s. Write-path tests (send back, R-fixes) covered locally only.

## Deploy #8 (Claude, 2026-12-12) — LIVE
- Approval: Firm "รอรวมแล้ว deploy รอบเดียว" (one combined deploy: A-14, B-12, A-15, B-13, B-14, A-16). Release = main 0cf099b after G-A16 PASS.
- Neon (unpooled URL, values never printed): ledger 9 → 13 (0009 rate limit, 0010 org FKs, 0011 farmer + land documents, 0012 review_eligibility). Counts unchanged by migrate (users 4, plots 200, transactions 1000, stock_ledger 1256, anomaly_cases 174, case_decisions 1, field_visits 1, system_settings 3).
- Seed upgrade v4 → v6 with production SEED_DEMO_PASSWORD: +1 demo farmer user (users 5), land_documents 69 (67 VERIFIED, 2 PENDING), eligibility ELIGIBLE 69 → 67, PENDING_REVIEW 123 → 125.
- Vercel: WSL CLI was logged out and Windows `vercel build` fails (EPERM symlink) → deployed with Windows CLI remote build: `vercel deploy --prod --build-env APP_RELEASE_SHA=<sha>` plus untracked a02 `.vercelignore` (.env*, .data, _codex_out). dpl_[REDACTED] READY, aliased woodsense.vercel.app.
- Smoke (no login): health ok + db ok + version 0cf099b; / 307, /farm 307, /settings 307, cron 401, audit report 401. Production e2e read-only: 11 PASS / 15 SKIP / 0 FAIL (farmer + write tests skip on remote).
- Unverified on prod: farmer login and /farm in a browser (Claude does not log in on production); sharp runtime on Vercel (photo upload path).
