# Known Limitations — WoodSense

WoodSense is an early-stage prototype integrating offline ML training outputs from Forestix with synthetic supply-chain records. Each limitation below separates what exists today from its operational impact.

## 1. Data
- **Synthetic transactions, farmers, suppliers, lots, and vehicles:**
  - **What:** All ~1,000 transactions, lots, vehicles, supplier networks, fake farmer identities (`F-SYN-xxxx`), 107 of the 200 plots, and synthetic phone/GPS anomaly signals are algorithmically generated rather than real commercial supply-chain records.
  - **Impact:** Supply-chain volumes, moisture/loss patterns, and collector/aggregator behaviours do not represent empirically verified commercial operations.
- **Forestix training set only (no blind dataset in repo):**
  - **What:** Real plot data is limited to the 93 Forestix training plots (`predictions.json`, `train_plots.geojson`, 93 evidence SVGs from revision `a3dd914`) across three Nan districts (Mae Charim, Pua, Tha Wang Pha); the Forestix blind-test dataset is absent and there is no real plot-to-farmer mapping.
  - **Impact:** Real ML-backed geographic coverage is restricted to those 93 training polygons, and training `label_class` (`G1–G4`) cannot be exposed as model predictions.

## 2. Machine Learning (Forestix Integration)
- **`OFFLINE` results come from a locked training run:**
  - **What:** `OfflineAdapter` looks up known plot IDs against the locked `a3dd914` training predictions (requiring unchanged geometry and supported cutoff) and returns `NO_RESULT` otherwise, while `MockAdapter` generates deterministic rule-based outputs (`GREEN`, or `AMBER` for small geometry, plus injected scenarios).
  - **Impact:** Newly drawn, boundary-edited, or arbitrary user-uploaded plots cannot receive real Forestix model predictions inside WoodSense.
- **`LIVE` adapter is interface-only and unverified:**
  - **What:** No Forestix HTTP service exists; `LiveAdapter` is an unverified HTTP client interface (`docs/icd.md` is empty) labelled in UI as `"Not verified — no live endpoint exists"`.
  - **Impact:** Live remote deforestation inference and end-to-end HTTP error/circuit behaviour cannot be executed or verified until an external Forestix API is built.
- **High `AMBER` rate in Forestix blind evaluation:**
  - **What:** In the Forestix team's 60-plot blind test (Wiang Sa + Santi Suk), `37/60` (`61.7%`) of plots were triaged `AMBER` due to small plot size (`< 3 rai` or `< 9` pure pixels), low confidence (`< 0.70`), or breaks within `30` days of the cutoff.
  - **Impact:** Most real-world plots will require manual triage in the human review queue rather than automated `GREEN`/`RED` classification.
- **Experimental risk weights and identity/GPS heuristics:**
  - **What:** The numeric risk scoring engine (`risk_rules`) and `IDENTITY_GPS_ANOMALY` detector (synthetic shared phones / `synthetic_vehicle_gps` bounds) are explicitly marked experimental.
  - **Impact:** Risk point weights, thresholds (`25`/`60`), and identity/GPS heuristics are not calibrated against real compliance or fraud outcomes.
- **Upstream Forestix licensing:**
  - **What:** The Forestix repository has no `LICENSE` file. The Product Owner confirmed the Forestix team's consent to publish training-set outputs in WoodSense (DECISIONS D-011, 2026-12-06).
  - **Impact:** Reuse of Forestix outputs outside this project needs the Forestix team's own permission.

## 3. Validation
- **Dual-seed synthetic benchmark with shared authorship:**
  - **What:** `npm run validate` evaluates detectors against two in-memory PGlite synthetic seeds (`20261206` and `20261219`) whose clean-by-construction baseline and injected anomaly scenarios were authored alongside the detectors.
  - **Impact:** Perfect benchmark scores (`112/0/0`, `P=1.00`, `R=1.00`) verify rule and wiring correctness under reseeding rather than field precision/recall on real supply-chain data.
- **Product benchmark excludes Forestix ML & `AMBER` reviews:**
  - **What:** Forestix `OFFLINE` predictions, `ML_REFERENCE` ground-truth labels, and `MODEL_REVIEW_REQUIRED` (`AMBER`) review-queue items are excluded from product anomaly scoring.
  - **Impact:** The validation page measures WoodSense's synthetic business-rule detectors only and does not re-evaluate Forestix deforestation model performance.

## 4. Satellite Imagery
- **No per-plot before/after satellite imagery:**
  - **What:** Per-plot historical before/after satellite raster chips are not stored in the repository; the plot detail page falls back to an empty state (`"ไม่มีภาพดาวเทียมก่อน–หลังที่ยืนยันได้สำหรับแปลงนี้"`) alongside the Forestix evidence SVG.
  - **Impact:** Reviewers cannot inspect plot-specific pre/post satellite rasters inside WoodSense and must rely on the Forestix evidence SVG and external or field evidence.
- **EOX basemap is `CC BY-NC-SA 4.0` context only:**
  - **What:** The satellite basemap and 2018-vs-latest comparison slider use EOX `s2cloudless-2020` WMTS tiles, licensed `CC BY-NC-SA 4.0` and explicitly labelled `"ภาพบริบท ไม่ใช่หลักฐานจากโมเดล"`.
  - **Impact:** The satellite view cannot serve as model-verified deforestation evidence, and its non-commercial license bars commercial deployment without switching imagery providers.

## 5. Hosting & Operations
- **Free-tier hosting:**
  - **What:** The planned deployment is Vercel Hobby (functions in `sin1`) with Neon Free Postgres (Singapore). There is no PostGIS; geometry is processed in the app with Turf. Analysis jobs advance via `after()` on request and `/api/jobs/tick`; email notifications are disabled (`"ยังไม่รองรับ"`).
  - **Impact:** Free-tier compute, storage and request-size limits bound throughput; a cold database or function adds latency on the first request.
- **Demo deployment only:**
  - **What:** The public instance runs in demo mode with seeded demo accounts and synthetic data.
  - **Impact:** It is for evaluation and demonstration, not for real farmer or business data.

## 6. Security
- **Serverless rate-limiting and unverified `LIVE` transport:**
  - **What:** Rate limiting (`10/min/IP` login, `120/min/user` mutations, `10/hour/user` imports) may use an in-memory LRU (documented limitation for serverless), and `LIVE` HTTP API key/circuit handling has not been tested against a real server.
  - **Impact:** In-memory rate limits are not shared across serverless instances, and `LIVE` endpoint authentication/retry resilience remains unverified.
- **4 MB upload limit:**
  - **What:** GeoJSON, CSV and attachment uploads are capped at 4 MB (HTTP `413` above it) because of the Vercel Hobby request body limit.
  - **Impact:** Larger imports must be split into several files.

## 7. Open QA Items
- **`QA-10` / `QA-12` (S3 — carried to B-06):**
  - **What:** Topbar user display name is still truncated with an ellipsis (`"ผู้ดูแลระบบ…"`) at `1440px` width in the map view.
  - **Impact:** Logged-in user identity is partially obscured in the header on desktop viewports.
- **`QA-13` (S3 — carried to B-06):**
  - **What:** Transactions table wraps `Txn ID` (e.g., `"TXN-SYN-"` / `"1000"`) and `Ext. Ref` across lines instead of enforcing `nowrap` and minimum column widths.
  - **Impact:** Transaction identifiers are harder to scan and compare in dense tables.
- **`QA-14` (S2 — carried to B-06):**
  - **What:** Several seeded factory-intake rows (`TXN-SYN-1000`, `0999`, `0997`) show unrealistic `1 kg` weights because `missingTrace` intakes on already-overdrawn lots compute `Math.max(1, floor(available * 0.12))` from a negative balance.
  - **Impact:** Demo intake tables display implausible `1 kg` intake weights until seed allocation is fixed in B-06.
- **`QA-15` (S3 — carried to B-06):**
  - **What:** Traceability graph default fit-to-view shrinks node labels to unreadable size (`≈ 6 px`) when a lot has many contributing origin plots.
  - **Impact:** Users must manually zoom or collapse/paginate origins to read node IDs and attribution details.
- **`QA-16` (S3 — carried to B-06):**
  - **What:** Anomaly table overflows horizontally at `1440px` (clipping the last column), wraps the `"EXPERIMENTAL"` pill badge internally, and truncates reason codes without a tooltip.
  - **Impact:** Case/investigation links and full reason codes are clipped on desktop screens.

_Open QA list as of 2026-12-07; updated at release (B-06)._
