# ARCHITECTURE — WoodSense (TRL4 prototype)

Owner: Claude · Implementer: Codex B · Status: APPROVED v1 (2026-12-06)

## 1. Shape: modular monolith, one deployable
```
apps/web  (Next.js 15 App Router, TypeScript strict)
 ├─ app/(auth)/login            UI
 ├─ app/(app)/...               11 pages (server components + client islands)
 ├─ app/api/...                 REST route handlers (JSON) — the "Backend API"
 └─ src/server/                 domain modules (no React imports)
     ├─ auth/        sessions, password hashing, RBAC guard `requireRole()`
     ├─ db/          Drizzle schema, client factory (PGlite | node-postgres | Neon)
     ├─ plots/       registry, versions, GeoJSON validation, area calc
     ├─ geo/         overlap engine (turf), area in rai (1 rai = 1,600 m²)
     ├─ forestix/    ML adapter: MockAdapter | OfflineAdapter | LiveAdapter(interface only)
     ├─ jobs/        analysis_jobs runner (QUEUED→PROCESSING→COMPLETED|FAILED|CANCELLED)
     ├─ transactions/ create/import/cancel/return/adjust, duplicate detector
     ├─ quota/       yield quota + utilisation (atomic, row-locked)
     ├─ ledger/      stock ledger + mass balance per plot/supplier/lot/season
     ├─ trace/       lots, lot_transfers (merge/split), graph builder
     ├─ anomaly/     detectors → anomaly_cases (reason codes)
     ├─ risk/        explainable rule-based scoring (versioned config)
     ├─ cases/       review queue, investigations, decisions, appeals
     ├─ reports/     CSV + printable HTML reports
     ├─ audit/       append-only audit_logs writer
     └─ settings/    versioned policies (cutoff, yield cap, thresholds, ML mode)
packages/  (none for v1 — keep it simple; shared types live in apps/web/src/shared)
fixtures/forestix/  predictions.json, predictions.csv, train_plots.geojson, evidence/*.svg (copied from Forestix a3dd914)
database/  drizzle migrations (generated) + seed scripts
tests/     vitest unit/integration (apps/web/tests) + Playwright e2e (tests/e2e)
docs/      required docs
```
Why not FastAPI + separate frontend: one free-tier deploy target, one language, zero cross-service auth, still layered (UI never touches DB; route handlers call `src/server/*`). Python is only needed by Forestix itself, which stays external (LiveAdapter calls it over HTTP when it exists). Recorded as D-001.

## 2. Data layer
- PostgreSQL 16 via **Drizzle ORM** + drizzle-kit migrations.
- Dev/test: **PGlite** (embedded Postgres, no Docker needed) — `DATABASE_URL` empty ⇒ PGlite at `./.data/pglite`.
- Prod: managed Postgres (Neon free tier preferred, chosen by Codex A) via `DATABASE_URL`.
- docker-compose.yml provides optional `postgres:16` (+ PostGIS image) for parity testing.
- Geometry stored as GeoJSON `jsonb` (EPSG:4326) + bbox columns (minLng,minLat,maxLng,maxLat numeric, indexed) for spatial prefilter; overlap/area computed in app with turf (equal-area via UTM 47N projection approx or turf.area geodesic). PostGIS NOT required (D-002). If deploy target has PostGIS, it is optional acceleration only.
- Money/weight: integers in **grams**? No — weights `numeric(14,3)` kg. Moisture `numeric(5,2)` %.
- All timestamps `timestamptz`, UTC; UI shows Asia/Bangkok.
- Every mutable business table: `id uuid pk`, `organization_id fk`, `created_at`, `updated_at`, `created_by`.

## 3. Entities (minimum, all required)
users, roles, user_roles, organizations, sessions, farmers, plots, plot_versions, crop_seasons, suppliers (type: COLLECTOR|AGGREGATOR|SILO|TRANSPORTER|FACTORY), vehicles, transactions, lots, lot_transfers, factory_intakes, ml_analysis_results, analysis_jobs, evidence_files, yield_quotas, stock_ledger, anomaly_cases, investigations, investigation_notes, attachments, review_decisions, appeals, audit_logs, system_settings (versioned rows), import_jobs, validation_runs, ground_truth_labels (synthetic only, never read by detectors).

Key rules:
- `ml_analysis_results` is **append-only**; plot shows latest by `analyzed_at`; history keeps all. Fields mirror Forestix schema + `adapter_mode (MOCK|OFFLINE|LIVE)`, `model_version`, `source_file`, `raw jsonb`.
- `plots` hold current geometry; every geometry/attribute change inserts `plot_versions` (version n, geometry, reason, changed_by).
- Status layers stored separately on plot (or derived view): `model_status` (from latest ML), `final_verified_status` (from latest human review_decision: VERIFIED_OK | NOT_ELIGIBLE | INSUFFICIENT_DATA | PENDING), `procurement_eligibility` (ELIGIBLE | NOT_ELIGIBLE | PENDING_REVIEW | SUSPENDED), `risk_level` (LOW|MEDIUM|HIGH|INSUFFICIENT_DATA), `investigation_status` (NONE|OPEN|IN_REVIEW|WAITING_INFO|FIELD_VISIT|DECIDED|APPEALED|CLOSED). A human decision never updates ml_analysis_results.
- `yield_quotas`: per plot per season: `cap_kg = area_rai × yield_cap_kg_per_rai(policy version)`, `approved_quota_kg` = cap only when procurement_eligibility = ELIGIBLE, else 0 (D-005). `quota_source_policy_version`.
- `transactions`: types PURCHASE (farmer→collector, has source_plot), TRANSFER (supplier→supplier, has lot), INTAKE (→factory), CANCELLATION / RETURN / ADJUSTMENT (reference original via `ref_transaction_id`). Columns: external_ref, document_hash (sha256 of normalised doc fields), weight_kg, moisture_pct, supplier_id, counterparty_id, source_plot_id, lot_id, vehicle_id, season_id, occurred_at, status (ACTIVE|CANCELLED|SUSPECTED_DUPLICATE|REJECTED). Unique (organization_id, external_ref) where not null.
- Quota consumption: in one DB transaction `SELECT … FOR UPDATE` on yield_quotas row, compute cumulative, insert transaction, update `consumed_kg`. Over-quota allowed to be recorded but flagged (raises anomaly) — never silently blocked unless policy `block_over_quota=true`.
- `stock_ledger`: double-entry-ish movements per (holder supplier, lot, season): OPENING, IN, OUT, LOSS (documented), ADJUSTMENT (valid, with approver). Available = opening + verified in − out − losses + adjustments. Violation when out > available + tolerance (policy, default 0.5%).
- Lots: `lot_transfers(parent_lot_id, child_lot_id, quantity_kg, kind MERGE|SPLIT|MOVE)`. Traceability = mass-balance (proportional attribution), labelled as such; never "physical identity".

## 4. ML adapter contract (src/server/forestix)
```ts
interface ForestixAdapter {
  mode: 'MOCK'|'OFFLINE'|'LIVE';
  submit(input: { plotId: string; geometry: GeoJSON.Polygon|MultiPolygon; cutoffDate: string }): Promise<{ externalJobId?: string; result?: ForestixResult }>;
  poll?(externalJobId: string): Promise<{ state: JobState; result?: ForestixResult; error?: string }>;
  health(): Promise<{ ok: boolean; detail: string }>;
}
```
- OFFLINE: looks up plot_id in imported predictions (fixtures or uploaded predictions.json/csv); not found ⇒ result with `model_status = null` and job COMPLETED with outcome `NO_RESULT` → plot risk INSUFFICIENT_DATA (never GREEN).
- MOCK: deterministic pseudo-result seeded by plot_id hash, follows decision.py rules exactly (port triage to TS + unit tests mirroring Forestix tests). Results tagged MOCK and shown with a "Mock" badge.
- LIVE: HTTP client to `FORESTIX_API_URL` (POST /analyze, GET /jobs/{id}); timeout, retry w/ backoff (3), circuit to FAILED. Marked "Not verified — no live endpoint exists" in UI/settings.
- Validation with zod against the Forestix schema (types, enums, nullability as observed in predictions.json).
- Jobs: created via API, processed by runner invoked with Next `after()` + a `/api/jobs/tick` endpoint (cron-safe, auth by CRON_SECRET). UI polls `/api/jobs/{id}` every 2 s; progress shown as state + elapsed time, never fake %.

## 5. Risk engine (explainable, versioned, EXPERIMENTAL)
Inputs per plot+season: model_status, data sufficiency, overlap %, quota utilisation, duplicate hits, mass-balance violations on linked lots, missing traceability, open cases.
Rules produce reason codes with points; config row in system_settings (`risk_rules`, version). Defaults (experimental):
- `ML_RED` +60 · `ML_AMBER` +25 · `ML_NO_RESULT` ⇒ INSUFFICIENT_DATA (short-circuit unless another HIGH rule fires)
- `OVERLAP_GT_20` +40, `OVERLAP_5_20` +15, `DUPLICATE_GEOMETRY` +50
- `QUOTA_OVER_100` +50, `QUOTA_90_100` +15, `SALES_ON_INELIGIBLE_PLOT` +40
- `DUPLICATE_TXN` +30, `MASS_BALANCE_VIOLATION` +35, `MISSING_TRACE` +20
- Level: ≥60 HIGH, 25–59 MEDIUM, <25 LOW. INSUFFICIENT_DATA when required inputs missing and score < 60.
Output: `{level, score, reasons:[{code, points, message_th, evidence_ref}] , rules_version}` stored on `risk_assessments` (append-only).

## 6. Anomaly detectors → anomaly_cases
Types: DEFORESTATION_RISK, POLYGON_OVERLAP, YIELD_MISMATCH, DUPLICATE_TRANSACTION, MASS_BALANCE_VIOLATION, MISSING_TRACEABILITY, INSUFFICIENT_DATA, IDENTITY_GPS_ANOMALY (EXPERIMENTAL, only from synthetic signals: same phone on >N farmers / vehicle GPS outside district).
Each case: severity (LOW|MEDIUM|HIGH|CRITICAL), reason_code, explanation_th, related entity ids (jsonb), evidence (jsonb refs), detected_at, status (NEW|TRIAGED|IN_INVESTIGATION|RESOLVED_FALSE_POSITIVE|RESOLVED_CONFIRMED|CLOSED), dedupe key (type+entity+season) so re-runs don't duplicate.
Detection runs: after import, after transaction create, and via "Run detection" button (admin/compliance).

## 7. Validation (product, not ML)
`npm run validate` (and button on Reports → Validation): compares open anomaly_cases vs `ground_truth_labels` (synthetic embedded cases) → per-type and overall precision/recall, stored in validation_runs with timestamp + git sha. Page shows latest run, never hardcoded. ML metrics (Forestix blind test) shown separately and cited as "reported by Forestix team, not re-run here".

## 8. Auth & security
- Email + password (bcryptjs cost 12) → session row + httpOnly, Secure, SameSite=Lax cookie (random 32-byte token, hashed in DB). 12 h expiry.
- Roles: ADMIN, COMPLIANCE_OFFICER, REVIEWER, FACTORY, AGGREGATOR, COLLECTOR, VIEWER. Permissions matrix in DESIGN_SPEC §9. Enforced server-side in every route handler and server action (`requireRole`), and every query filtered by `organization_id` of session.
- Input validation: zod on every API body/query. GeoJSON: type Polygon/MultiPolygon, closed rings, ≥4 positions, lng 97–106 / lat 5–21 (Thailand bounds, configurable), self-intersection check (turf kinks), max 5,000 vertices, max file 5 MB.
- CSV import: papaparse, max 10 MB / 20,000 rows, header schema check, row-level errors, preview before commit, idempotent by external_ref.
- SVG evidence: sanitized with DOMPurify (svg profile, no foreignObject/script/on*), served from `/api/evidence/:id` with `Content-Type: image/svg+xml`, `Content-Security-Policy: default-src 'none'; style-src 'unsafe-inline'; sandbox`, displayed via `<img>`.
- Rate limiting: login 10/min/IP, mutations 120/min/user, imports 10/hour/user (DB or in-memory LRU; documented limitation for serverless).
- Security headers via next.config (CSP, X-Frame-Options DENY, Referrer-Policy, Permissions-Policy).
- Secrets only via env; `.env.example` lists names; no secrets committed. Demo passwords come from `SEED_DEMO_PASSWORD` env at seed time.
- Audit: every mutation writes audit_logs (actor, action, entity, before/after jsonb diff, ip hash, at). Audit table has no update/delete path in code.

## 9. Public demo safety
- Banner "DEMO — ข้อมูลจำลอง" on every page; provenance chip per record (FORESTIX_TRAIN = real Forestix training output on public LDD-labelled plots · SYNTHETIC = generated).
- Demo accounts per role. Public sign-up disabled.
- Admin "Reset demo data" (re-seed) + optional nightly cron.

## 10. Env vars
DATABASE_URL, SESSION_SECRET, SEED_DEMO_PASSWORD, FORESTIX_MODE (MOCK|OFFLINE|LIVE, default OFFLINE), FORESTIX_API_URL, FORESTIX_API_KEY, CRON_SECRET, APP_BASE_URL, NODE_ENV.

## 11. Health
`GET /api/health` → `{status, db: ok|error, adapter: mode+health, version: git sha, time}` (no secrets).
