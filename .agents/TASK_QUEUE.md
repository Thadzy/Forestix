# TASK_QUEUE — owner Claude
States: BACKLOG · READY · IN_PROGRESS · IN_REVIEW · CHANGES_REQUESTED · APPROVED · BLOCKED · DONE
Rule: only one Codex B task IN_PROGRESS at a time (single working tree, branch per task). Codex A never edits `apps/`, `database/`, `fixtures/`, `tests/`.

---
## B-01 Foundation — DONE
- Agent: Codex B · Branch: `b-01-foundation`
- Objective: runnable app skeleton with real DB, auth, RBAC, shell, seed data and Forestix offline/mock adapter.
- Context: ARCHITECTURE.md §1–4, §8–11; DESIGN_SPEC.md §1–3, §9, Login; PROJECT_CONTEXT.md §3.
- Dependencies: none.
- Files/modules: `apps/web/**` (scaffold), `database/**`, `fixtures/forestix/**` (copy from `reference/Forestix` a3dd914: predictions.json, predictions.csv, train_plots.geojson, evidence/*.svg), root `package.json` (npm workspaces), `docker-compose.yml`, `.env.example`, `README.md`, `docs/QUICKSTART.md`, `docs/DATABASE_SCHEMA.md`.
- Expected output:
  1. Next.js 15 + TS strict + Tailwind v4 + shadcn/ui, tokens & fonts exactly per DESIGN_SPEC §1, app shell §2 (sidebar, topbar, season selector, DEMO banner, ⌘K palette stub that searches plots/farmers), 403/404 pages, placeholder pages for all 11 routes rendering h1 + EmptyState (no dead nav links).
  2. Drizzle schema for ALL entities in ARCHITECTURE §3 + risk_assessments, sessions, attachments, investigation_notes, validation_runs, ground_truth_labels; FKs, unique constraints, indexes (org_id, foreign keys, plot bbox, txn external_ref, txn document_hash, anomaly dedupe key); generated migrations in `database/migrations`.
  3. DB client factory: PGlite when DATABASE_URL empty; `postgres`/node-postgres when set (works with Neon pooled URL).
  4. Auth: login/logout, sessions, `requireUser`, `requireRole`, org scoping helper; rate limit on login; security headers in next.config.
  5. Audit writer used by every mutation helper.
  6. Forestix adapter (MOCK, OFFLINE, LIVE-interface) + zod schema matching predictions.json + TS port of `decision.py` triage with tests mirroring Forestix `tests/test_decision.py` cases; analysis_jobs runner + `/api/jobs`, `/api/jobs/[id]`, `/api/jobs/tick`.
  7. Evidence import: sanitize SVG (DOMPurify/isomorphic-dompurify), store in evidence_files, serve `/api/evidence/[id]` with headers per ARCHITECTURE §8.
  8. Seed (`npm run db:seed`, idempotent, deterministic with fixed RNG seed): org, 7 demo users (one per role, password from SEED_DEMO_PASSWORD), 3 seasons, 93 Forestix plots (geometry from train_plots.geojson; OFFLINE results; DO NOT store label_class as model output — store it only in ground_truth_labels with type ML_REFERENCE), 107 synthetic plots inside Nan (Mae Charim/Pua/Tha Wang Pha/Wiang Sa/Santi Suk bounding areas — synthetic geometry only, no blind data) with MOCK results, ~120 synthetic farmers, ~12 collectors, 4 aggregators/silos, 15 vehicles, 1 factory, ~1,000 transactions across seasons, lots with merges/splits, factory intakes, stock ledger openings; embed ~10% ground-truth anomalies of the 8 types (ARCHITECTURE §6) recorded in ground_truth_labels; a subset of GREEN plots pre-verified ELIGIBLE by a seeded review decision (D-005). Provenance on every record.
  9. `/api/health`.
- Acceptance criteria: `npm install && npm run db:migrate && npm run db:seed && npm run dev` works on a fresh clone with no env except SEED_DEMO_PASSWORD (PGlite); login as each demo role works; nav to all 11 routes works with no console errors; `/api/health` returns db ok; typecheck + lint clean; seed counts printed and match targets (±5%).
- Test requirements: vitest unit tests for triage port, zod schema parse of all 93 predictions, SVG sanitizer (script/onload/foreignObject stripped), auth guard (403 for wrong role), seed determinism (same counts twice). `npm test` green.
- Status: DONE — Claude verified 2026-12-06 (typecheck ok, tests 20/20 at D: path, /api/health ok OFFLINE 93, admin login + shell per DESIGN_SPEC §2). Merged 7c4f5e0.

## B-02 Domain engines — DONE (B-02b fixes verified, merged 2026-12-06)
Overlap engine, yield quota (atomic), stock ledger + mass balance, duplicate detection, transactions service (create/import/cancel/return/adjust), lots/trace graph builder, anomaly detectors (8 types, dedupe), risk engine (versioned rules), validation runner + `npm run validate`. Full unit tests incl. concurrency test for quota (two parallel purchases cannot both consume last quota). Docs: API_CONTRACT.md (draft), ML_INTEGRATION.md.
Also: JSON route handlers for these services (used by B-03/B-04 UI): plots (list/filter/detail/create/update geometry/upload GeoJSON), transactions (list/create/import CSV/cancel/return/adjust), quota, ledger/mass-balance, trace graph, anomalies (list/run detection/resolve), risk. All with zod + requireRole + org scope + audit. Request body limit 4 MB (Vercel Hobby). `db:seed` ends by running detection + risk so UI has data. Upload limits in ARCHITECTURE §8 are superseded: GeoJSON/CSV ≤ 4 MB.
Acceptance: validation run on seed gives per-type precision/recall computed (no hardcode); targets recall ≥ .80, precision ≥ .70 overall — if not met, report honestly with analysis.

## B-03 UI: Overview, Map, Plots — DONE (merged 2026-12-07)
Also fix QA-05. Data must come from B-02 APIs/services (no hardcoded numbers). Re-run migrate+seed locally so UI shows D-014 data. Verify in a real browser (Playwright screenshot of /, /map, /plots, /plots/[id] at 1440 and 390 widths saved to _codex_out/screens/b03/) and list them in the report.
DESIGN_SPEC P1, P2 (draw/edit/upload/overlap/search/legend/basemaps/side panel), P3 list+detail incl. evidence, before/after (D-009), history, job status.

## B-04 UI: Transactions, Quota & Mass Balance, Traceability, Anomaly Center, Data Management — DONE (merged 2026-12-07)
DESIGN_SPEC P4, P5, P6, P7, P9 incl. import wizard + templates + Forestix offline import.

## B-05 UI: Review & Investigation, Reports & Audit, Settings — BACKLOG
DESIGN_SPEC P8, P10, P11; two-person approval, appeals, attachments, printable reports, CSV exports, policy versioning, ML connection test, demo reset.

## B-06 Hardening & release candidate — BACKLOG
Playwright e2e for flows F1–F7, responsive checks, security review (authz matrix tests per route), performance (map 200 plots < 1 s render), production build, Dockerfile, docs set (PRODUCT_REQUIREMENTS, DESIGN_SYSTEM, SYSTEM_ARCHITECTURE, DATABASE_SCHEMA, API_CONTRACT, ML_INTEGRATION, QUICKSTART, DEMO_GUIDE, TEST_REPORT, TRL4_VALIDATION, DEPLOYMENT_GUIDE, KNOWN_LIMITATIONS), deploy handoff block. Also fix QA-12..QA-19 (QA-14 root cause in QA_REPORT). docs/PRODUCT_REQUIREMENTS, DESIGN_SYSTEM, KNOWN_LIMITATIONS already drafted (Gemini, verified by Claude 2026-12-07) — update them for B-05/B-06 changes, do not rewrite.

## QA-xx (Claude) — created after each milestone review.

---
## A-01 Deployment strategy (no deploy) — DONE (reviewed)
- Agent: Codex A · Branch: none (writes only `.agents/CODEX_A_REPORT.md`)
- Objective: choose hosting for ARCHITECTURE (Next.js 15 node runtime + Postgres) using existing free accounts; no account creation, no paid plan, no deploy.
- Acceptance: report lists what is logged in/available on this machine (vercel/neon/supabase/render/fly/railway/cloudflare CLIs, `gh auth status`), recommended target + DB with free-tier limits, required env vars, cron option for `/api/jobs/tick`, risks, exact step list for Phase 7, rollback procedure, what needs Product Owner action (e.g. login, accept terms).
- Status: IN_PROGRESS (dispatched 2026-12-06)

## A-02 Production deploy — BLOCKED (waits: release gate R-1 + Product Owner approval D-013 + Forestix team consent D-011)

---
## 2026-12-07 re-plan after Firm's revised brief (D-020..D-023)
## A-03 MVP fixes + roles 7→3 + exploratory testing — IN_PROGRESS (Codex A, dev authorised by Firm D-022, worktree ../WoodSense-a03, branch a-03-mvp-fixes)
## B-07 Sentinel-2 monthly before/after + change zones (D-021) — READY (Codex B next window, own worktree from main; new module + plot-detail tab only)
## B-05 (revised) Review queue, two-officer confirmation, close case after field visit, FP/FN feedback export, reports & audit, settings — BACKLOG (starts after A-03 merged; uses 3 roles)
## A-02 MVP deploy — after A-03 merged + Claude gate (MVP scope; P8/P10/P11 shown as "กำลังพัฒนา")
