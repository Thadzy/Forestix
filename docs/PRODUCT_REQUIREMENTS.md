# Product Requirements — WoodSense

## 1. Problem Statement
WoodSense is a geospatial supply-chain verification and deforestation-risk intelligence prototype for feed maize (`ข้าวโพดเลี้ยงสัตว์`), piloted in Nan province, Thailand. The local maize supply chain flows from Farmer/Plot → Local Collector/Mill (`ล้ง`) → Aggregator/Silo → Transport → Feed Factory.

Existing traceability systems (CPF/BKP style) answer "is the *declared plot* clean?" but do not publicly answer "did the *sold volume* really come from that plot?" WoodSense acts as a verification layer on top of traceability by combining satellite deforestation flags (from the external Forestix model) with yield-cap checks, polygon overlap detection, duplicate-transaction detection, mass-balance ledger checks, explainable risk scoring, and a human review workflow. It flags, explains, and queues cases for human decision-making; it never declares anyone guilty and never automatically penalises a farmer.

In the Forestix team's 60-plot blind test (Wiang Sa and Santi Suk), `37/60` plots (`61.7%`) were classified `AMBER`, making a structured human-in-the-loop review queue essential rather than optional.

## 2. Users & Roles (Server-Enforced RBAC)
WoodSense enforces 7 roles server-side on every route handler and server action via `requireRole()`, scoped to the session's `organization_id` (an organization represents one buyer group, e.g., the demo org `"WoodSense Demo Feed Co."`):

| Role | Primary Scope & Permissions |
|---|---|
| `ADMIN` | Full org access: view all pages, manage plots/transactions, run ML/detection, assign/investigate/decide/approve cases (approve ≠ decider), file appeals, export reports, manage users/policies/settings and demo reset. |
| `COMPLIANCE_OFFICER` | Full org operational access: view all pages, manage plots/transactions, run ML/detection, assign/investigate/decide/approve cases (≠ decider), file appeals, export reports; read-only access to policy settings. |
| `REVIEWER` | View all org pages (no settings), run ML analysis/detection, investigate cases (notes/info requests), record review decisions, export reports. Cannot assign cases, approve decisions, or edit plots/transactions. |
| `FACTORY` | View org pages (no settings), create/import factory intake transactions, cancel/return/adjust own transactions, export reports. |
| `AGGREGATOR` | View own network only, create/import and cancel/return/adjust own transactions, file appeals, export own reports. |
| `COLLECTOR` | View own supplier scope only, create/edit/draw/upload GeoJSON for own farmers' plots, create/import and cancel/return/adjust own transactions, file appeals, export own reports. |
| `VIEWER` | Read-only access across org pages (no settings) and reports/export. |

## 3. Scope Prioritisation

### Must-Have (Prototype Scope)
- **M1:** Geospatial dashboard (KPI strip, interactive map, priority case queue, risk distribution, activity feed).
- **M2:** Registered plot monitoring and deforestation anomaly flagging (or explicit `"ข้อมูลไม่พอ"` / `INSUFFICIENT_DATA` state).
- **M3:** Before/after satellite comparison view (context basemap yearly mosaic slider or explicit empty state when unavailable, alongside Forestix evidence SVG).
- **M4:** Polygon overlap detection across registered plots.
- **M5:** Yield anomaly detection (targeting Recall ≥ 0.80 on embedded synthetic cases).
- **M6:** Explainable risk scoring (`LOW`, `MEDIUM`, `HIGH`, `INSUFFICIENT_DATA`) with reason codes (targeting Precision ≥ 0.70 on embedded synthetic cases).
- **M7:** Human-in-the-loop review workflow with evidence inspection, two-person approval, and append-only audit trail.

### Should-Have (MVP Scope)
- Unregistered-area monitoring
- Historical land use
- Alerts (in-app; email currently disabled)
- Investigation management
- Report generation (CSV and printable HTML)
- Mass-balance traceability per collector

### Won't-Have (Out of Scope)
- Automatic punishment / automated farmer penalties
- Dedicated farmer mobile app
- Self-service farmer identity verification
- Multi-country support

## 4. Application Pages (11 Authenticated Pages)
*(Authentication uses a separate `/login` page with email/password login, clickable demo-role credentials when enabled, and no public sign-up.)*

1. **P1 Overview (`/`)** — Executive dashboard for the selected crop season showing a clickable 9-cell KPI strip (total plots, GREEN/AMBER/RED/insufficient counts, purchases in tonnes, over-quota tonnes, open anomalies, pending reviews), an interactive status-layered map (toggleable by Model, Risk, or Final status), the top-10 priority cases table, a district-level risk distribution stacked bar chart, and a recent audit activity feed.
2. **P2 Geospatial Monitoring (`/map`)** — Full-bleed hero map interface with a collapsible layers/filter/legend panel (search by Plot ID or farmer, OpenFreeMap `positron` vs EOX satellite basemap toggle, status/district/provenance filters, overlap layer) and a plot inspector side panel, supporting polygon drawing, vertex editing with mandatory change reason, GeoJSON batch upload with feature validation preview, and Forestix re-analysis triggers.
3. **P3 Plot Verification (`/plots`, `/plots/[id]`)** — Searchable, filterable plot registry table with bulk actions ("วิเคราะห์ใหม่", "ส่งเข้าคิวตรวจ") and a two-column plot detail view separating identity/map/evidence tabs (Forestix evidence SVG, context before/after slider or empty state, version/ML/decision history, linked transactions/cases) from the Forestix model readout, yield-quota gauge, and explainable risk score breakdown.
4. **P4 Transactions (`/transactions`)** — Operational ledger for `PURCHASE`, `TRANSFER`, `INTAKE`, `CANCELLATION`, `RETURN`, and `ADJUSTMENT` records with search, multi-facet filters, CSV import/export, a creation modal displaying live plot eligibility/quota/duplicate warnings (requiring explicit acknowledgement rather than silent blocking), and a detail drawer with immutable adjustment chains and duplicate-resolution actions.
5. **P5 Quota & Mass Balance (`/quota`)** — Three-tab view (**Plot Quotas**, **Mass Balance**, **Alerts**) tracking per-plot seasonal caps vs approved quotas and utilisation bars, per-holder/lot/season stock movements (`Available = Opening + Verified In − Out − Documented Losses + Valid Adjustments`) with running-balance drawers and supplier in-vs-out charts, and links to over-quota or mass-balance anomaly cases.
6. **P6 Traceability (`/trace`)** — Interactive mass-balance supply-chain graph (`@xyflow/react`) arranged in left-to-right swimlanes (`Plot → Farmer → Collector → Silo → Truck → Factory`) showing proportional `kg` and `%` attribution from factory intakes/lots back to source plots (and forward from plots), highlighting broken provenance links as dashed red edges to an unknown-origin node, with an accessible indented-tree fallback view.
7. **P7 Anomaly Center (`/anomalies`)** — Triage console listing deduplicated `anomaly_cases` across 8 detector types (`DEFORESTATION_RISK`, `POLYGON_OVERLAP`, `YIELD_MISMATCH`, `DUPLICATE_TRANSACTION`, `MASS_BALANCE_VIOLATION`, `MISSING_TRACEABILITY`, `INSUFFICIENT_DATA`, and experimental `IDENTITY_GPS_ANOMALY`), complete with severity/type/status/season/district filters, evidence deep-links, investigation escalation, and false-positive closure requiring a reason.
8. **P8 Review Queue (`/review`, `/review/[caseId]`)** — Prioritised investigator queue (`My Cases`, `Unassigned`, `All`, `Closed`) and a 3-zone case workspace displaying read-only Forestix model results alongside a 4-step investigation panel (`Triage → Info/Field Visit → Decision → Close`), timestamped notes, evidence attachments, two-person decision approval, appeals, and training-feedback export marking.
9. **P9 Data Management (`/data`)** — Administrative data workspace with sub-tabs for Farmers, Plots, Suppliers, Vehicles, Crop Seasons, Transactions, Lots, Factory Intakes, and Import Jobs, providing CRUD forms, template downloads, a 4-step CSV/GeoJSON import wizard with schema validation and preview, and an offline Forestix results uploader (`predictions.json`/`.csv` + SVG archive).
10. **P10 Reports & Audit (`/reports`, `/reports/print/...`)** — Reporting hub containing printable A4 HTML and CSV exports (Plot Verification, Anomaly, Supplier Risk, Mass Balance, Investigation), an immutable Audit Trail viewer with expandable JSON before/after diffs, and a Validation tab comparing live-measured product validation metrics (dual-seed precision/recall) separately from Forestix team blind-test metrics.
11. **P11 Settings (`/settings`)** — Admin-only configuration hub (Compliance read-only for policies) managing users, roles/permissions, organization metadata, versioned policies (cutoff date, yield cap `kg/rai`, over-quota blocking, mass-balance tolerance, two-person approval), editable risk rules/thresholds, ML adapter mode (`MOCK`/`OFFLINE`/`LIVE`) with connection testing, in-app notification preferences, and demo data reset.

## 5. Business Rules

### 5.1 Plot Status Layers
Plot statuses are stored and displayed as independent layers; human review decisions never mutate append-only `ml_analysis_results` rows:
- **`model_status`** (latest ML result): `GREEN` | `AMBER` | `RED` (or `null` / `NO_RESULT`).
- **`final_verified_status`** (latest human `review_decision`): `VERIFIED_OK` | `NOT_ELIGIBLE` | `INSUFFICIENT_DATA` | `PENDING`.
- **`procurement_eligibility`**: `ELIGIBLE` | `NOT_ELIGIBLE` | `PENDING_REVIEW` | `SUSPENDED`.
- **`risk_level`**: `LOW` | `MEDIUM` | `HIGH` | `INSUFFICIENT_DATA`.
- **`investigation_status`**: `NONE` | `OPEN` | `IN_REVIEW` | `WAITING_INFO` | `FIELD_VISIT` | `DECIDED` | `APPEALED` | `CLOSED`.

### 5.2 Yield Cap (`900 kg/rai`) & Quota Rules
- Plot area is computed geodesically (`turf.area`, `1 rai = 1,600 m²`).
- Default yield cap is `900 kg/rai` — a rule-based upper bound (based on OAE ~650–800 kg/rai plus margin), not an ML yield prediction.
- Per plot per crop season (`2024/25 Main`, `2025 Off`, `2025/26 Main`), `cap_kg = area_rai × yield_cap_kg_per_rai(policy_version)`.
- `approved_quota_kg` equals `cap_kg` only when `procurement_eligibility = ELIGIBLE`; otherwise it is `0`.
- `YIELD_MISMATCH` checks cumulative season purchases against theoretical `cap_kg` for **all** plots and fires only when cumulative sales exceed `cap_kg` (severity scaled by `%` over).
- Purchases on `PENDING_REVIEW` plots are permitted provisionally (flagged with a `"ยังไม่ยืนยันสิทธิ์"` chip and counted in KPIs, adding `+10` `SALES_ON_PENDING_PLOT` risk, without raising an anomaly).
- `SALES_ON_INELIGIBLE_PLOT` fires only when `procurement_eligibility` is `NOT_ELIGIBLE` or `SUSPENDED`, or when the latest `model_status` is `RED`.
- Quota updates run inside a single DB transaction using `SELECT ... FOR UPDATE` on `yield_quotas`; over-quota transactions are recorded and flagged unless policy `block_over_quota=true`.

### 5.3 Mass Balance & Traceability
- `stock_ledger` tracks movements per `(holder supplier, lot, season)`: `OPENING`, `IN`, `OUT`, `LOSS` (documented losses such as moisture shrink), and `ADJUSTMENT` (valid, with approver).
- `Available = Opening + Verified In − Out − Documented Losses + Valid Adjustments`.
- A `MASS_BALANCE_VIOLATION` occurs when `out > available + tolerance` (policy default `0.5%`).
- Lot transformations (`lot_transfers`: `MERGE`, `SPLIT`, `MOVE`) support **mass-balance traceability** (proportional kg attribution), explicitly labelled as such and never as physical parcel identity.
- Mass-balance violations apply to the lot/holder (supplier) rather than penalising every contributing source plot (`+35` to supplier/lot risk; linked plots receive only informational `LINKED_LOT_ISSUE` `+5`).

### 5.4 Polygon Overlap
- Plot boundaries are stored as EPSG:4326 GeoJSON `jsonb` with indexed bounding-box columns (`minLng`, `minLat`, `maxLng`, `maxLat`) for spatial prefiltering; overlap intersections and areas are calculated in-app with Turf.
- Overlaps trigger `POLYGON_OVERLAP` anomaly cases and risk rules (`OVERLAP_GT_20`, `OVERLAP_5_20`, `DUPLICATE_GEOMETRY`).
- Editing a plot's geometry creates a new `plot_versions` record (requiring a reason), re-runs overlap checks, and marks prior ML results stale.

### 5.5 Duplicate Transaction Detection
- Transactions carry an optional `external_ref` (unique per `(organization_id, external_ref)` where non-null) and a `document_hash` (SHA-256 of normalised document fields).
- Matching `external_ref` or `document_hash` marks a transaction `SUSPECTED_DUPLICATE`, raises `DUPLICATE_TRANSACTION`, and lets reviewers confirm non-duplicate or mark duplicate in the drawer.
- Cancellations, returns, and adjustments create new linked transactions (`ref_transaction_id`) and never mutate the original record.

### 5.6 Explainable Risk Engine (Experimental, Versioned)
Risk scores are computed per plot+season (and supplier/lot for mass-balance) using versioned rules in `system_settings` (`risk_rules`) and stored append-only in `risk_assessments` with reason codes, points, Thai explanations, and evidence references:

| Rule Code | Points | Condition / Scope |
|---|---:|---|
| `ML_RED` | +60 | Latest ML `model_status` is `RED` |
| `ML_AMBER` | +25 | Latest ML `model_status` is `AMBER` |
| `ML_NO_RESULT` | `INSUFFICIENT_DATA` | Short-circuits unless another `HIGH` rule fires |
| `DUPLICATE_GEOMETRY` | +50 | Duplicate plot boundary |
| `OVERLAP_GT_20` | +40 | Polygon overlap > 20% |
| `OVERLAP_5_20` | +15 | Polygon overlap 5%–20% |
| `QUOTA_OVER_100` | +50 | Cumulative sales > 100% of cap |
| `QUOTA_90_100` | +15 | Cumulative sales 90%–100% of cap |
| `SALES_ON_INELIGIBLE_PLOT` | +40 | Sale on `NOT_ELIGIBLE`/`SUSPENDED` or `RED` plot |
| `SALES_ON_PENDING_PLOT` | +10 | Provisional sale on `PENDING_REVIEW` plot |
| `DUPLICATE_TXN` | +30 | Suspected duplicate transaction |
| `MASS_BALANCE_VIOLATION` | +35 | Supplier/lot outflow exceeds available + tolerance |
| `LINKED_LOT_ISSUE` | +5 | Plot linked to a lot with mass-balance violation |
| `MISSING_TRACE` | +20 | Missing parent lot / broken traceability link |

- **Risk Levels:** `HIGH` (`≥ 60`), `MEDIUM` (`25–59`), `LOW` (`< 25`), `INSUFFICIENT_DATA` (required inputs missing and score `< 60`).

### 5.7 Two-Person Approval & Appeals
- Recording a review decision requires selecting `VERIFIED_OK`, `NOT_ELIGIBLE`, or `INSUFFICIENT_DATA`, entering a reason (`≥ 20` characters), and attaching `≥ 1` evidence reference.
- When the active policy enables two-person approval, submitting a decision transitions the case to `DECIDED` awaiting approval by a `COMPLIANCE_OFFICER` or `ADMIN` who is **not** the original decider.
- Decided/closed cases may be appealed (`APPEALED`), routing to re-review by a different reviewer. Closing a case requires an approved decision and logs an audit entry.

## 6. Non-Functional Requirements
- **Authentication & Sessions:** Email + password (`bcryptjs` cost 12); DB-backed sessions with `httpOnly`, `Secure`, `SameSite=Lax` cookie storing a hashed 32-byte random token (`12 h` expiry). Public sign-up is disabled; secrets are supplied solely via environment variables.
- **RBAC & Organization Isolation:** Every API route handler and server action enforces `requireRole()`, and every business query filters by the authenticated session's `organization_id`.
- **Input & File Validation:** Zod schemas validate all API bodies/queries. GeoJSON polygons must be `Polygon`/`MultiPolygon` with closed rings (`≥ 4` positions), within configurable Thailand bounds (`lng 97–106`, `lat 5–21`), non-self-intersecting (`turf kinks`), and `≤ 5,000` vertices.
- **Upload Limits:** GeoJSON, CSV and case attachments are limited to 4 MB (4,000,000 bytes; `apps/web/src/shared/operations.ts`), returning HTTP `413` above it. This supersedes the larger limits in ARCHITECTURE §8 because of the Vercel Hobby request body limit.
- **SVG & Web Security:** Forestix SVG evidence is sanitized with DOMPurify (`svg` profile; no `foreignObject`, `<script>`, or `on*` attributes), served from `/api/evidence/:id` with `Content-Type: image/svg+xml` and `Content-Security-Policy: default-src 'none'; style-src 'unsafe-inline'; sandbox`, and rendered via `<img>`. App headers set CSP, `X-Frame-Options: DENY`, `Referrer-Policy`, and `Permissions-Policy`.
- **Rate Limiting & Auditability:** Rate limits apply to login (`10/min/IP`), mutations (`120/min/user`), and imports (`10/hour/user`). Every mutation writes to append-only `audit_logs` (actor, action, entity, before/after JSON diff, IP hash, timestamp) with no update or delete path in code.
- **Observability & Demo Safety:** `/api/health` reports DB, adapter health, git SHA, and time without secrets. Public demo mode displays a persistent `"DEMO — ข้อมูลจำลอง"` banner and per-record provenance chips (`FORESTIX_TRAIN` vs `SYNTHETIC`).

## 7. Success Metrics
- **Product Anomaly Validation (Measured, Not Hardcoded):** Evaluated via `npm run validate` and `GET /api/validation?runs=paired` (displayed on `/reports` → Validation) across two fresh in-memory PGlite runs (Demo seed `20261206` and Independent seed `20261219`), stored in `validation_runs` with timestamp and git revision:
  - Overall micro-averaged **Precision ≥ 0.70** on embedded synthetic cases.
  - Overall micro-averaged **Recall ≥ 0.80** on embedded synthetic cases.
  - Excludes Forestix `OFFLINE` training results, `ML_REFERENCE` labels, and `MODEL_REVIEW_REQUIRED` (`AMBER`) review-queue items.
- **External ML Reference Metrics:** Forestix blind-test metrics (and v1 targets: `recall_g1 0.85`, `fpr 0.10`, `cutoff acc 0.90`, `≤ 30 s/plot`) belong to the Forestix team, are displayed separately as `"reported by Forestix team, not re-run here"`, and are not re-executed inside WoodSense.
