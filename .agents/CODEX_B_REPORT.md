# B-04 report

## Status: DONE

Five operations pages verified on a production build in Chromium 156 with an isolated PGlite seed. The browser run completed F3, F4 and F7, exercised all seven demo roles, and captured ten screenshots.

## Branch / commits

- Branch `b-04-ops-ui` created from `main` at `85cca24`.
- `b5942ad` implements the operations pages and imports.
- `ac9cc54` adds the Playwright harness and fixes found during verification.
- `8bc8ed6` was committed concurrently after checkout and was preserved. The B-04 work is in local commits.

## What was built

| Criterion | Status | Verified |
| --- | --- | --- |
| P4 Transactions | Implemented & Verified | Filtered and paginated table, create dialog with live warnings and acknowledgement, CSV preview and commit, invalid-row download, document hash and related lot/correction links, duplicate actions, CSV export. Chromium confirmed the red over-quota flow, the duplicate quarantine and both review actions, and a return/adjust/cancel chain that retained the original weight. |
| P5 Quota & Mass Balance | Implemented & Verified | Plot quotas and utilisation, four balance levels, running ledger drawer, supplier in/out chart, and linked alerts. Chromium checked all four levels, chart, ledger drawer, alerts and an eligible plot's red utilisation above 100%. |
| P6 Traceability | Implemented & Verified | Search by lot, transaction, plot and factory intake. Chromium verified an intake's source plot kg and percentage, the dashed missing-link node, tree view and forward trace from a plot. Lot and holder risk are available in node details. |
| P7 Anomaly Center | Implemented & Verified | Type counts, severity/status/season/district filters, evidence drawer, investigation creation, reasoned false-positive closure and the Identity/GPS EXPERIMENTAL badge. Chromium confirmed state after persistence. |
| P9 Data Management | Implemented & Verified | Nine tabs, registration forms and templates for source entities, import history, and a four-step import wizard. Chromium verified all tabs, farmer registration, reordered CSV columns, row-error download, GeoJSON import, Forestix JSON with SVG ZIP, Forestix CSV with loose SVG, and a subsequent OFFLINE job using the imported evidence. |
| Roles, upload limits and audit | Implemented & Verified | Chromium exercised Admin, Compliance, Reviewer, Factory, Aggregator, Collector and Viewer UI controls and server denials. A 4,000,001-byte CSV was rejected with HTTP 413. The isolated database contained audit events for transaction creation and all three corrections, duplicate review, investigation and closure, registry creation, CSV/GeoJSON imports, Forestix evidence and appended results. |

Partial: none. Unverified: none within the requested local acceptance criteria. Planned: none for B-04.

### Screenshots

Files are under `_codex_out/screens/b04/`. Each PNG was opened for visual review. Playwright checked document width, and image headers confirmed viewport dimensions.

| Page | 1440 ? 900 | 390 ? 844 |
| --- | --- | --- |
| `/transactions` | `transactions-1440x900.png` | `transactions-390x844.png` |
| `/quota` | `quota-1440x900.png` | `quota-390x844.png` |
| `/trace` | `trace-1440x900.png` | `trace-390x844.png` |
| `/anomalies` | `anomalies-1440x900.png` | `anomalies-390x844.png` |
| `/data` | `data-1440x900.png` | `data-390x844.png` |

## Commands run + real output tails

### `npm run typecheck` (exit 0)

```text
> woodsense@0.1.0 typecheck
> npm run typecheck -w @woodsense/web


> @woodsense/web@0.1.0 typecheck
> tsc --noEmit
```

### `npm run lint` (exit 0)

```text
> woodsense@0.1.0 lint
> eslint --config apps/web/eslint.config.mjs apps/web database --max-warnings 0
```

### `npm test` (exit 0)

```text
   ✓ B-02 domain services through PGlite > atomically accepts only one of two purchases competing for the final blocked quota  856ms
   ✓ B-02 domain services through PGlite > previews over-quota warnings, requires acknowledgement, posts corrections and preserves original weight  2623ms
   ✓ B-02 domain services through PGlite > previews/commits CSV, quarantines hash duplicates, and makes external refs replay-safe  1595ms
   ✓ B-02 domain services through PGlite > attributes merged and split lots proportionally, masks other networks and creates missing-origin cases  3227ms

 Test Files  5 passed (5)
      Tests  43 passed (43)
   Start at  20:08:02
   Duration  25.82s (transform 945ms, setup 0ms, collect 11.70s, tests 29.28s, environment 1ms, prepare 1.27s)
```

### `npm run build` (exit 0)

```text
├ ƒ /api/transactions/preview              225 B         104 kB
├ ƒ /api/validation                        225 B         104 kB
├ ƒ /data                                3.61 kB         167 kB
├ ƒ /login                               1.95 kB         116 kB
├ ƒ /map                                 54.4 kB         190 kB
├ ○ /_not-found                            225 B         104 kB
├ ƒ /plots                               4.97 kB         154 kB
├ ƒ /plots/[id]                           5.1 kB         141 kB
├ ƒ /quota                               19.9 kB         350 kB
├ ƒ /[section]                             164 B         107 kB
├ ƒ /trace                               86.8 kB         237 kB
└ ƒ /transactions                        4.44 kB         168 kB
+ First Load JS shared by all             103 kB
  ├ chunks/18-a0b900fcac7d553e.js        46.9 kB
  ├ chunks/87c73c54-09e1ba5c70e60a51.js  54.2 kB
  └ other shared chunks (total)          2.16 kB


○  (Static)   prerendered as static content
ƒ  (Dynamic)  server-rendered on demand
```

### `npm run db:migrate` (exit 0)

```text


> @woodsense/web@0.1.0 db:migrate
> tsx ../../database/migrate.ts

Migrations applied (pglite)
```

### `npm run db:seed` (exit 0)

```text
> npm run db:seed -w @woodsense/web


> @woodsense/web@0.1.0 db:seed
> tsx ../../database/seed.ts

Seed counts: {"organizations":1,"users":7,"seasons":3,"plots":200,"forestixPlots":93,"syntheticPlots":107,"farmers":120,"collectors":12,"aggregatorsAndSilos":4,"factories":1,"vehicles":15,"transactions":1000,"lots":108,"lotTransfers":148,"factoryIntakes":60,"stockOpenings":108,"modelResults":200,"evidenceFiles":93,"verifiedDecisions":76,"mlReferenceLabels":93,"syntheticAnomalyLabels":112,"anomalyCases":174,"riskAssessments":600,"greenPlots":113,"eligibleGreenPlots":68,"purchases":840,"eligiblePurchases":672}
```

### `npm run validate` (exit 0)

Actual seed rows and overall results. Each anomaly type passed in both runs.

```text
Dataset: Demo seed Seed: 20261206
Run: 2026-12-07T13:08:29.016Z Git: ac9cc54b1eabff1f604a10428726e49885ca6ab0 ID: a4e6076a-633b-4c5d-9ec6-def0b67aa5d6
Seed counts: {"organizations":1,"users":7,"seasons":3,"plots":200,"forestixPlots":93,"syntheticPlots":107,"farmers":120,"collectors":12,"aggregatorsAndSilos":4,"factories":1,"vehicles":15,"transactions":1000,"lots":108,"lotTransfers":148,"factoryIntakes":60,"stockOpenings":108,"modelResults":200,"evidenceFiles":93,"verifiedDecisions":76,"mlReferenceLabels":93,"syntheticAnomalyLabels":112,"anomalyCases":174,"riskAssessments":600,"greenPlots":113,"eligibleGreenPlots":68,"purchases":840,"eligiblePurchases":672}
OVERALL (micro)                    112     0     0    1.0000    1.0000  PASS
Dataset: Independent seed Seed: 20261219
Run: 2026-12-07T13:08:32.070Z Git: ac9cc54b1eabff1f604a10428726e49885ca6ab0 ID: 3fe4e42c-4055-4086-93e9-5595599c9844
Seed counts: {"organizations":1,"users":7,"seasons":3,"plots":200,"forestixPlots":93,"syntheticPlots":107,"farmers":120,"collectors":12,"aggregatorsAndSilos":4,"factories":1,"vehicles":15,"transactions":1000,"lots":108,"lotTransfers":148,"factoryIntakes":60,"stockOpenings":108,"modelResults":200,"evidenceFiles":93,"verifiedDecisions":76,"mlReferenceLabels":93,"syntheticAnomalyLabels":112,"anomalyCases":174,"riskAssessments":600,"greenPlots":113,"eligibleGreenPlots":68,"purchases":840,"eligiblePurchases":672}
OVERALL (micro)                    112     0     0    1.0000    1.0000  PASS
Targets: precision >= 0.70, recall >= 0.80
```

### `node tests/e2e/b04-operations.cjs` (exit 0)

```text
Chromium 156.0.8078.4
SCREEN /transactions 1440x900
SCREEN /quota 1440x900
SCREEN /trace 1440x900
SCREEN /anomalies 1440x900
SCREEN /data 1440x900
SCREEN /transactions 390x844
SCREEN /quota 390x844
SCREEN /trace 390x844
SCREEN /anomalies 390x844
SCREEN /data 390x844
FLOW F3 acknowledged quota warning, red utilisation above 100%, linked YIELD_MISMATCH
P4 correction chain preserves original weight; P7 investigation and false-positive state persisted
FLOW F4 duplicate CSV hash, invalid row download, CSV export, linked duplicate case and reviewer action
FLOW F7 intake backward attribution (kg and %), unknown dashed node, tree and plot-forward trace
P9 all entity tabs, add farmer, remapped headers, row errors, GeoJSON, append-only Forestix JSON/ZIP and CSV/SVG; 4 MB enforced
RBAC all seven demo roles; UI controls, scoped reads and server write denials
PASS B-04 browser verification
```

## Decisions I made

- Admin and Compliance manage source registries and Forestix imports. Collector plot edits and supplier transaction writes use the existing permission groups. Scoped transaction references accept the actor's network and its upstream supplier for transfers. Factory accounts create intakes for their own factory.
- CSV headers map by name. When a batch has invalid rows, the user sees the errors before confirming. Commit revalidates and records the accepted rows and job summary. Unique external references are retained, while same-hash rows with different external references enter duplicate review.
- Forestix files match the registered WoodSense Plot ID or a known training reference. Uploaded results are append-only, tagged OFFLINE and USER, and stay separate from human decisions. The job runner can reuse a matching upload for the Forestix cutoff and unchanged geometry. Evidence is matched by basename, sanitized, and stored separately.
- The 4 MB limit applies to the entire upload request, including JSON or multipart framing. Expanded SVG evidence from a ZIP also has a 4 MB limit.
- Successful drawer mutations reload the selected record after commit. Import results remain visible until the wizard is closed. Mobile Traceability starts with the tree view. Dense desktop graphs preserve zoom and pan controls.
- Verification screenshots stay in the repository's ignored output directory. The Playwright harness is tracked.

## Known issues / TODO for next task

- The two validation results measure synthetic procurement scenarios with shared scenario/detector authorship under D-017. They are local product-validation results.
- Trace edges display recorded movement weights. The adjacent attribution table provides the proportional kg and percentages for the selected lot or intake.

## How Claude can verify

Use a fresh PGlite directory. Set `SEED_DEMO_PASSWORD` privately in the environment used for seeding and the browser test. Leave `DATABASE_URL` unset for local PGlite.

```powershell
$env:PGLITE_DATA_DIR = "_codex_out/b04/reviewer-db"
$env:APP_BASE_URL = "http://localhost:3144"
npm run db:migrate
npm run db:seed
npm run validate
npm run typecheck
npm run lint
npm test
npm run build
npm run start -w @woodsense/web -- --hostname localhost --port 3144
```

From a second terminal in the repository root, with the same seed password in the environment:

```powershell
node tests/e2e/b04-operations.cjs
```

The harness defaults to port 3144 and uses the built-in demo accounts shown on `/login`. Set `WOODSENSE_TEST_URL` for a different local endpoint or `WOODSENSE_CHROMIUM` for an installed Chromium executable. Verify `/transactions`, `/quota`, `/trace`, `/anomalies` and `/data`. The harness writes to `_codex_out/screens/b04/` and mutates the selected test database. The verification server was shut down after the run.
