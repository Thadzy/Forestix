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
