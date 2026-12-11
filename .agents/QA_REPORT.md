# QA_REPORT — owner Claude
Evidence-based review per milestone. Format per item: ID · area · finding · severity (S1 blocker / S2 major / S3 minor) · status.

(no reviews yet)

## G-B01 review (2026-12-06) — PASS
Evidence: `npm run typecheck` ok; `npm test` 20/20 at D: path with spaces; `/api/health` → db ok, OFFLINE 93; browser login admin → shell (sidebar, topbar season selector, DEMO banner, version+sha+mode footer) per DESIGN_SPEC §2. Pages are placeholders by design (B-03..B-05).
Notes: none blocking. Seed counts taken from B report (200 plots / 1,000 txns / 100 GT labels) — will be re-checked through B-02 validation output.

## G-B02 review (2026-12-06) — CHANGES_REQUESTED
Evidence: B report validation table (run 6a15bbb): recall 1.00, precision 0.1527 overall. Root causes (Claude analysis):
- QA-01 (S1, spec bug by Claude/D-005): `SALES_ON_INELIGIBLE_PLOT` fires on every sale to a PENDING_REVIEW plot → 527 FP. Fix spec → D-014.
- QA-02 (S2): INSUFFICIENT_DATA raised for MOCK low-confidence results (24 FP). Low confidence = model AMBER = review-queue item, not an INSUFFICIENT_DATA anomaly → D-015.
- QA-03 (S2): MOCK adapter produces RED on non-injected synthetic plots (4 FP). Baseline synthetic plots must be clean unless a scenario is injected → D-016.
- QA-04 (S2): validation runs on the same seed the detectors were developed against → add independent seed run (D-017).

## G-B02b review (2026-12-06) — PASS (merged)
Evidence (Claude re-run at 45f37de/eb78e5a): `npm test` 42/42, lint ok, typecheck ok; `npm run validate` → Demo seed 20261206 OVERALL 112/0/0 P=1.00 R=1.00; Independent seed 20261219 same. Code check: detectors (`server/anomaly/detectors.ts`) never read ground_truth_labels/scenario plan — no label leakage; perfect score is explained by clean-by-construction baseline (D-016), documented in docs/TRL4_VALIDATION.md "Limits". Interpretation: wiring/rule correctness under reseeding, NOT field performance.
- QA-05 (S3): `npm run validate` on an unmigrated local DB fails with only "Failed query" and hides the cause → print root cause + hint "run npm run db:migrate". Fix in B-03.

## G-B03 visual review (2026-12-06 21:10, screenshots _codex_out/screens/b03, commit 485d91e) — CHANGES_REQUESTED
Overall: layout, tokens, Thai copy, KPI strip, map, legend, status chips and plot detail match DESIGN_SPEC well. Mobile 390 OK. B ran out of quota before its own browser checks → acceptance still Partial.
- QA-06 (S1, D-012 leak): Forestix plot IDs encode the ML ground-truth class (`G2-MC-002`, `LOSS-MC-046`, G1..G4/LOSS). They are shown as the primary Plot ID in tables, map, cases. Fix: give every plot a neutral public code `NAN-<DIST>-<NNNN>` (district abbrev, deterministic order) used everywhere in UI/API/exports; keep Forestix id in `forestix_ref`, visible only inside the model result block as "Forestix ref" for ADMIN/COMPLIANCE. Search must still match forestix_ref for admins. Synthetic plots also use the same scheme (no "SYN" in code; provenance chip already says synthetic).
- QA-07 (S2): Risk shows "ปานกลาง" on GREEN + ยืนยันแล้ว + รับซื้อได้ plots with 10–25 % quota use (e.g. G2-MC-013). Expected LOW unless a reason applies. Investigate which reasons/season produce it; risk shown must be for the selected season; add the score + top reason in a tooltip in the table. Acceptance: on seed, a GREEN ELIGIBLE plot with no anomaly and < 90 % use is LOW; report the level distribution per model status in the B report.
- QA-08 (S2): Overview "เคสที่ควรตรวจสอบก่อน" table overflows horizontally (assignee column clipped, reasons truncated mid-word). Use fixed layout: severity · case/plot · reason (2-line clamp) · age; move assignee into case/plot cell second line.
- QA-09 (S3): Synthetic plots are laid out in visible rectangular grids on the map (clusters near Tha Wang Pha, Ban Phu Yaeng, Wiang Sa) — looks fabricated. Scatter synthetic plots with irregular spacing along roads/valleys of the 5 districts (still synthetic, still labelled), irregular 5–9 vertex polygons 1–25 rai. Keep validation scenarios intact (re-run validate).
- QA-10 (S3): topbar user name truncated "ผู้ดูแลระบบ…" at 1440 — allow full name (max-width 200).

## G-B03b review (2026-12-06 ~22:00, Codex A partial, commit d72b78f) — CHANGES_REQUESTED
Verified from screenshots b03b: QA-06 fixed (NAN-<DIST>-NNNN codes everywhere seen), QA-08 fixed (4-column table, no overflow), QA-09 improved (no rectangular grids), validate both seeds still 112/0/0.
Open:
- QA-07 → root cause found by Codex A: lot-level MASS_BALANCE_VIOLATION (+35) propagated to every source plot. Fix per D-019.
- QA-10 still truncated in map-1440 screenshot ("ผู้ดูแลระบบ…") — recheck.
- QA-11 (S3): overview case column shows a 4-char hash fragment before the plot code ("de52 NAN-PUA-0017") for some rows and "CASE-f9ed236" for others → always show `CASE-xxxxxxx` on line 1 and plot code + assignee on line 2.
- Functional browser checks of draw/edit/upload/overlap/search/basemap/re-analysis NOT yet done (A ran out of quota).

## G-B03c review (2026-12-07) — PASS (merged)
Evidence: B-03c report + Claude check of screenshots b03c (map with selected plot NAN-MC-0004: chips, Forestix ref visible to admin only, quota, evidence thumbnail) + `npm test` re-run. Risk distribution now sane: GREEN 2025-main 81 LOW / 29 MEDIUM / 3 HIGH (demo seed). validate both seeds 112/0/0. Functional map checks (draw, edit+version, GeoJSON import, overlap tooltip, search/URL, EOX + fallback, re-analysis polling) reported Implemented & Verified by B with Playwright.
- QA-12 (S3, carry to B-06): topbar user name still ellipsised in map-1440 screenshot.

## G-B04 review (2026-12-07 20:20, commits b5942ad/ac9cc54/a0c60e0) — PASS (merged), polish carried to B-06
Evidence (Claude re-run at a0c60e0): typecheck ok, lint ok, `npm test` 43/43, `npm run validate` both seeds 112/0/0. Screenshots b04 (transactions, quota, trace, anomalies, data @1440/390) checked against DESIGN_SPEC P4–P7, P9: layout, tokens, Thai copy, status chips, mass-balance disclaimer on trace page all OK. B reports F3/F4/F7 + 7 roles + 413 on 4,000,001-byte CSV verified in Chromium (Unverified by Claude in browser; accepted on report + screenshots).
- QA-13 (S3): Transactions table wraps Txn ID ("TXN-SYN-" / "1000") and Ext. Ref; set nowrap + min width for ID/ref/lot columns.
- QA-14 (S2): several factory-intake rows have weight 1 kg (TXN-SYN-1000, 0999, 0997) — looks like a seed remainder artifact; investigate seed lot→intake allocation, fix so intake weights are realistic (keep validation 112/0/0).
- QA-15 (S3): Trace graph default fit makes node labels unreadable (≈6 px) when many origins; default to zoom ≥ 0.8 focused on the selected lot, origins column paginated/collapsed ("+N plots"), fit-all as a button.
- QA-16 (S3): Anomaly table overflows horizontally at 1440 (last column clipped); "EXPERIMENTAL" badge wraps inside its pill; reason code truncated. Drop/merge a column (move detected-at under case id), badge nowrap, reason code with title tooltip.
- QA-14 root cause (Gemini medium analysis, verified by Claude at database/seed.ts:216-222 + seed-scenarios.ts:46,53-54): the 8 tail intake slots per season are 4 overdraw + 4 missingTrace. Overdraw intakes drive their network lot to ≤ −500 kg; later missingTrace intakes on the same lot compute `Math.max(1, floor(available*0.12))` from the negative balance → 1 kg. Fix for B-06: missingTrace weight must not depend on the (overdrawn) source stock, e.g. `Math.max(500, floor(max(available,0)*0.12))` or a fixed realistic range from the seeded RNG; normal intakes floor 500 kg with weight ≤ available. Must keep validate 112/0/0 both seeds.
- QA-17 (S2, carry to B-06): /quota plot table shows negative 'คงเหลือ' (e.g. NAN-MC-0003 −232) for PENDING_REVIEW plots with provisional sales (approved 0 per D-005). Show remaining against approved quota only when ELIGIBLE; for PENDING show '—' + chip 'ยังไม่ยืนยันสิทธิ์' and sold vs theoretical cap.
- QA-18 (S2, found by Firm 2026-12-07): Firm's local dev DB (.data/pglite) still held pre-QA-09 synthetic plots (axis-aligned rectangles on a 0.006° grid, e.g. NAN-TWP-0001) although current seed code makes irregular corridor plots → local DB was never re-created after the seed change. Claude moved it to .data/pglite-old-20261207 and re-ran migrate+seed (counts match). B-06: seed must detect a stale/older seed version and refuse or rebuild (store seed version in system_settings), and QUICKSTART must say how to reset.
- QA-19 (S3, product, found by Firm): drawing a plot outside Nan (KMUTT, Bangkok) is accepted as NAN-UNK-0001. Expected by spec (Thailand bounds), but the UI should warn "อยู่นอกพื้นที่นำร่องจังหวัดน่าน" and use a neutral code prefix (not NAN-) for plots outside Nan; result is NO_RESULT → ข้อมูลไม่พอ (OFFLINE has no prediction for new geometry).

## G-A03 review (2026-12-08 ~01:10, branch a-03-mvp-fixes @ edfe681, merged to main as e4a125b) — PASS with follow-ups
Browser pass by Claude on localhost:3100 (fresh db:reset + seed, 1440x900 and 390x844):
- Roles: login lists 4 demo accounts (admin, officer1, officer2, monitor). MONITOR: write buttons hidden; POST /api/transactions, /api/anomalies/run, /api/plots, /api/data/farmers → 403; GETs 200. OFFICER: run detection 200, create transaction 201, CSV import preview+commit 200 (1 row inserted).
- Two-officer rule: officer1 proposes RESOLVED_CONFIRMED on a DEFORESTATION_RISK case (200), officer1 self-confirm → 403 "ต้องให้เจ้าหน้าที่อีกคนยืนยันรายการนี้", officer2 confirm → 200, confirmedBy = officer2.
- QA-19 fixed: plot drawn at KMUTT (Bangkok) → code PLT-0001, plot page shows "อยู่นอกพื้นที่นำร่องจังหวัดน่าน".
- QA-13/14 fixed (no 1 kg intakes, Txn ID nowrap). QA-16 fixed (no horizontal overflow at 1440 or 390; table becomes cards at 390). QA-17 fixed (no negative remaining on /quota; transaction form shows "เหลือก่อนถึงเพดาน" ≥ 0). QA-15 fixed (trace centres the selected lot at zoom 0.9, labels readable, "+N แปลงต้นทาง" toggle).
- Irregular plot shapes and risk-reason panel OK.
New:
- QA-20 (S2, fixed by Claude on main): trace graph canvas renders black (#141414) when the OS/browser prefers dark mode, because @xyflow/react uses light-dark() and the app sets no color-scheme. Fix: `.ops-trace-canvas .react-flow { color-scheme: light }` in operations.css (the installed xyflow has no colorMode prop). Verified light canvas in browser with dark preference.
- QA-21 (S3, B-06): farm contact phone shows internal code "SYN-PHONE-…" instead of a realistic synthetic number with a จำลอง chip.
- QA-22 (S3, B-06): CSV-imported transactions get code "TXN-<uuid>" while UI-created ones and seed use short codes; use the same short sequence.
- QA-23 (S3, B-06): plot page shows district enum "MUEANG_NAN" instead of the Thai label; district for plots outside Nan should be "นอกพื้นที่นำร่อง" rather than defaulting to a Nan district.

## Unslop UI pass (2026-12-08 03:15, Claude, plan approved by Firm "แก้ทั้งหมดรวม KPI")
Applied _codex_out/unslop-plan.md on main: page subtitles removed (U3), dialog/drawer descriptions that repeated titles removed (U4/U7; PageHeading/OpsDialog description now optional, Radix aria-describedby cleared when absent), arrows removed from work-links, KPI cells and command palette (U21), trace link names its target (U22), em dashes removed from demo banner and trace notice, constant DEMO pill removed (U9). U23: overview KPI strip leads with "รอตรวจ" and "Anomaly" (tinted, full-size numbers; others lighter); quota tab leads with "เกินเพดาน". Kept: transaction-form description, status key line, footer version/SHA/mode, meaningful arrows (old → new, seller → receiver), pagination "ถัดไป" arrow, icon-only mobile row link. Evidence: typecheck, lint, 116/116 tests; browser check of overview, quota, trace at 1440 on localhost:3000.

## G-B07 review (2026-12-08 04:20, branch b-07-sentinel d70e659/fe87c0f by Codex A, merged as c50461c) — PASS
- Claude re-ran in the b07 worktree: typecheck ok, lint ok, `npm test` 120/120, validate 112/0/0 both seeds (after migrate + seed of the worktree DB).
- Code check: Planetary Computer origin fixed, `redirect: "error"`, abort signal/timeout, maxDuration 25 s, GET needs login, refresh POST limited to analysisRoles, images served from our API (CSP img-src 'self' ok).
- Live on localhost:3000 (main + migration 0006): NAN-MC-0009 compare 200 in 4.96 s cold, 57 ms cached; PNG 200 image/png. Scenes 2025-12-01 (cloud 0.0005%) vs 2026-12-06 (cloud 73.6%, plot pixels usable, coverage 100%).
- Screenshots (worktree _codex_out/screens/b07): GREEN/RED/synthetic at 1440 and 390 OK, empty state "ไม่มีภาพที่ใช้ได้ในเดือนนี้" OK, red change overlay OK.
- Follow-ups (S3, B-06): "ส่งเคสตรวจสอบ" link shows even when change < threshold (spec: only when ≥ threshold); legend square for "ขอบแปลง" looks like a checkbox; images are ~14×14 px upscaled (true 10 m resolution) → add caption "ความละเอียด 10 ม./พิกเซล"; production needs migration 0006 + deploy (new RC, D-013 approval).

## G-B06a review (2026-12-08 04:30, Codex A WIP 7d3ac29 committed by Claude after A quota ended; merged) — PASS
- Claude gate in worktree: typecheck ok, lint ok, `npm test` 126/126, validate 112/0/0 both seeds, `npm run build` ok, `npm audit --omit=dev` 0 vulnerabilities (drizzle-orm ^0.45.2, postcss override 8.5.34 for next).
- Browser on production build (localhost:3300, officer1): plot NAN-MC-0001 shows phone 082-422-0009 + "จำลอง" chip, district "แม่จริม" (no enum); CSV import commit → code TXN-0001; /api/health version = short SHA; /api/jobs/tick exports GET+POST with the same cron check (503 locally because CRON_SECRET is unset).
- Closes QA-21, QA-22, QA-23, A-02 cron/version/audit follow-ups, B-07 follow-ups (review link only when reviewable change, line swatch, 10 m caption).

## G-B05 review (2026-12-09 01:45, branch b-05-review 12ab622/775fa4a/549dc29 by Codex B, merged as 7133745) — PASS
- Claude gate in worktree: typecheck ok, lint ok, `npm test` 152/152, validate 112/0/0, `npm audit --omit=dev` 0 vulnerabilities (the 2 critical/5 moderate are dev-only).
- Code check: visit photo checks size ≤ 4 MB, MIME allow-list and magic bytes (JPG/PNG), stored in DB, served with org scope + `no-store` + `nosniff`; `requireDifferentConfirmer` blocks self-confirm (403); CSV via Papa `escapeFormulae`; policy table append-only by DB trigger (migration 0007 has no DROP/DELETE); only `plots/[id]/imagery` sets maxDuration.
- Screenshots (worktree _codex_out/screens/b05, 14 files) reviewed: queue, case 1440/390 OK.
- Not verified by Claude: logged-in browser run (relied on Codex B Playwright); Vercel function count (MCP lacks team scope) → deploy #3 must run `vercel build` first and stop if > 12 functions.
- Follow-ups (B-06b): alert bell shows 80+ on first visit (no last-read yet) → cap "99+" or seed last-read at login; health version build-time constant.

## G-B06b review (2026-12-09 02:25, branch b-06b-polish 8f73298 by Codex B) — PASS
- Claude gate in worktree: typecheck ok, lint ok, 157/157 tests, validate PASS both seeds, `npm audit` (full tree) 0, build ok with APP_RELEASE_SHA → health route bundle contains the SHA.
- Release version order: APP_RELEASE_SHA → VERCEL_GIT_COMMIT_SHA → git → "unavailable" (build time). Deploys must use local `vercel build` + `--prebuilt` or set APP_RELEASE_SHA.
- Alert bell: first visit counts last 7 days only; shows "99+". Dev deps: vitest 4, overrides esbuild 0.25.12 / vite 7.3.8 (dev only).

## G-GEM1 review (2026-12-09 02:55, Gemini high via aiorch sandbox --write, merged 36b7d5b) — PASS
- Gemini analysed the review queue (server/review, components/review, shared/review, tests) and patched 3 UI issues: double submit while pending (case-workspace send/visit), stale alert poll restoring the badge after close (alerts.tsx), pager upper bound when offset ≥ total (pager.tsx). Claude reviewed the diff; typecheck ok, lint ok, 157/157 tests.
- Gemini hypotheses checked by Claude: role gap on read functions — not real (all roles internal, org-scoped); ZodError on bad id — not real (page checks uuid, apiError maps ZodError → 400); plot investigationStatus set CLOSED while another case on the same plot is still open (service.ts finish) — REAL, minor → follow-up QA-24. Whitespace-only notes/reason pass browser validation then fail server-side — minor UX → QA-25.
- Not in production yet (deploy #4 is a487c20).

## G-B08 review (2026-12-09 ~11:00, branch b-08-qa24 c491495 by Codex B, reviewed by Claude Sonnet) — PASS
- Gate in worktree: typecheck ok, lint ok, 158/158 tests (new regression test fails before fix), validate PASS both seeds, build ok from clean .next, npm audit --omit=dev 0.
- Code: finish() no longer forces plots.investigationStatus = CLOSED; after closing the case it sets CLOSED only when NOT EXISTS other open cases (openStatuses, org-scoped) on the plot, in the same transaction after the plot row update (row lock). Closes QA-24.
- QA-25: visit notes / close reason / policy reason trimmed client-side; whitespace-only shows ErrorState and sends no request (Codex Playwright check, not re-run by Claude).
- Not in production yet (live a487c20). Pending for deploy #5: 36b7d5b (Gemini UI fixes) + this merge.

## G-B09 review (Playwright e2e, 2026-12-09) — PASS
- Branch b-09-e2e (da972b6), test-only: playwright.config.ts + apps/web/e2e/* (auth, pages, roles, review, alerts), README section, 1 lesson. No app code changed.
- Claude gate in ../WoodSense-b06: typecheck ok, lint ok, 158/158 vitest, `npm run e2e` 15/15 PASS (2.5 min, isolated .data/e2e on port 3100, random SEED_DEMO_PASSWORD), npm audit 0. Codex ran e2e twice: 15/15 both.
- Remote mode (E2E_BASE_URL) skips write tests automatically; not yet run against production.
- Code review R-AST (Codex B gpt-6.2-astra, read-only) logged in _codex_out/R-AST-review.md: 19 findings; Claude confirmed R01 (case close sets procurement eligibility for any case type), R03 (salesEligibility still INELIGIBLE on RED after confirmed FP), R04 (re-requested plot review leaves plot investigationStatus CLOSED). Others Unverified.

## G-A10 review (R01–R04 fixes, 2026-12-10) — PASS
- Branch a-10-review-fixes (ca882b3, Codex A). R01 plot eligibility changes only for MODEL_REVIEW_REQUIRED / DEFORESTATION_RISK closes; R02 decision references the case's MODEL_RESULT evidence (same plot + org), manual cases keep latest result; R03 RED is sellable only when ELIGIBLE + VERIFIED_OK + a closed, second-officer-confirmed NO_ENCROACHMENT decision for that same model result (same rule in preview, quota, detector); R04 new cases with plotId reopen plot investigationStatus in the same transaction (org-scoped, IN_REVIEW kept). No migration.
- Claude gate in ../WoodSense-a03: typecheck ok, lint ok, 161/161 vitest (4 new tests fail on base per Codex), validate PASS both seeds 112/0/0 (fresh PGLITE_DATA_DIR; the old .data/pglite there fails with "unreachable"), npm audit 0, e2e 15/15 (3.1 min). Codex: clean build 43/43.
- Read the service diff: org scope kept on every new query/update. Not retroactive: decisions recorded before this patch are not recomputed.

## G-B11 + G-A12 review (2026-12-10) — PASS
- B-11 (8022057, Codex B): R05 pending-confirmation guard, R15 send back with reason (OFFICER only, not the proposer; pending decision row removed, full prior state kept in audit), R09 one open-case definition + plot-level count shown separately, R11 role projection of audit for MONITOR (web + CSV), import errors store row + code. 6 new tests fail on base (Codex).
- A-12 (e60ced3, Codex A): R06 bangkokDate for ledger + purchases, R07 grams > 0 after conversion, R08 import preview uses commit duplicate rule, R10 validation compares run findings with ground truth, R14 migration 0008 stock_ledger append-only trigger. 9 new tests fail on base (Codex).
- Claude gate: B-11 in its worktree (typecheck, lint, 167/167, validate 112/0/0 ×2, audit 0, e2e 15/15). Combined main 565b916 in ../WoodSense-rc2 (npm ci): typecheck ok, lint ok, 176/176, build 43/43, migrate + seed ok, validate PASS both seeds 112/0/0, npm audit 0, e2e 15/15.
- Not done from R-AST: R12 shared login rate limit, R13 composite FKs, R16/R17 import performance, R18 image decode check.

## G-A14 + G-B12 review (2026-12-10) — PASS
- A-14 (feb1404): R12 login rate limit in Postgres (`rate_limit_buckets`, 10/IP/60 s + 10 failed/account/15 min, hashed keys), R13 composite `(id, organization_id)` FKs ×99, cross-org rows before migrate = 0. Migrations 0009 + 0010. Tests 5 new (fail-before 0/5).
- B-12 (a317bea, de5af33, rebased on A-14): R17 ID-scoped validate + scoped detection (1 txn: 48→39 queries, lock 223→104 ms), R16 CSV commit per 250 rows with progress + idempotent retry (5,000 rows: max lock 74.3→2.9 s), R18 sharp decode check, 40 MP cap, EXIF/GPS stripped (new photos only), E2E_PORT.
- Gate on de5af33 (tree = main bfd04c6): typecheck, lint, test 187/187, validate 112/0/0 ×2, audit 0, build 4 bundles, e2e 15/15 (port 3101). Claude re-ran typecheck + test 187/187 on main.
- Known: per-account lockout lets anyone lock the shared demo account for 15 min with 10 wrong passwords. Unverified: migration 0010 (99 FK swaps) on Neon; sharp linux runtime on Vercel.

## G-A16 (Claude-implemented, 2026-12-12) — PASS
- A-16 done by Claude (Firm: "ทำต่อจนเสร็จเลยไม่ต้องรอ Codex"): d4fce1d + 228a07e, merged main 0cf099b.
- Rule: `plots.review_eligibility` = field-review result; `procurement_eligibility` = PENDING_REVIEW ("รอเอกสารสิทธิ์") until one land document is VERIFIED (migration 0012, backfill). Verify/reject re-syncs eligibility, audit `UPDATE_PLOT_ELIGIBILITY`, quotas (delta 0). Detection unaffected (uses INELIGIBLE + cap only).
- Settings > บัญชีเกษตรกร (ADMIN only): create 1 account per farmer, 12-char temp password shown once (hash only, not in audit), disable/enable + reset revoke sessions.
- /farm: eligibility chip + reason, map fits own plots. Seed v6: VERIFIED demo title per eligible plot, 2 plots left PENDING (fewest sales); seed counts now report review-based eligibility + `awaitingTitlePlots: 2`.
- Gate on d4fce1d: typecheck, lint, test 283/283, validate 112/0/0 ×2, audit 0, build ok, e2e 26/26 (port 3110). UI checked locally: farmer-accounts tab + one-time password dialog, /farm.
- Not covered by a test: review `finish()` path closing a case as ELIGIBLE on a plot without a title (covered by unit `effectiveEligibility` + code review only).
