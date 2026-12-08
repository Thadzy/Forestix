# WoodSense B-02 API contract (draft)

All paths below are under `/api`. Route handlers use the WoodSense session cookie. ADMIN, OFFICER and MONITOR can read and export data from their organization. ADMIN and OFFICER can mutate business records as described in [the permission matrix](PRODUCT_REQUIREMENTS.md#2-users--roles-server-enforced-rbac). An authenticated role without the requested capability receives 403. An ID outside the permitted organization receives 404 on detail routes.

Send mutations as JSON with `Content-Type: application/json` and the app's origin. The UTF-8 request body limit is 4,000,000 bytes, including the JSON wrapper. Mutations allow 120 requests per minute per user. Import preview and commit share a limit of 10 requests per hour per user. Rate limits are per server process. A valid write, its ledger and quota changes, and its audit entries commit together. Row-specific CSV errors use savepoints within the audited import.

List endpoints support `limit` (default 100, max 500), `offset`, and `q` unless stated otherwise. Responses include `{ items, total, offset, limit }`. Dates use ISO 8601. Transaction date filters and season membership use Asia/Bangkok dates. Weights in database-backed records are decimal strings, while totals, warnings, and graph quantities are numbers in kg.

| Method and path | Input and result |
| --- | --- |
| GET `/domain-options` | Searchable seasons, farmers, suppliers, vehicles for form controls. |
| GET `/plots` | Filters `seasonId`, `farmerId`, `district`, `bbox` as west,south,east,north, `modelStatus`, `eligibility`, `finalStatus`, `provenance`, `riskLevel`. Each item includes GeoJSON, model summary, eligibility, assessment, and geometry staleness. |
| GET `/plots/:id` | Returns plot, geometry/attribute history, model results, review decisions and overlap polygons. |
| POST `/plots` | `{ district, farmerId, geometry, reason, name?, seasonId? }`. Allocates a public Plot ID, with prefix `PLT-` when outside Nan but inside Thailand bounds. Creates the plot and its first version. Response has `plot`, `overlaps` and `outsideNan`. |
| PATCH `/plots/:id` | `{ geometry?, district?, farmerId?, reason, expectedVersion? }`. Includes the current version for optimistic concurrency when the caller supplies it. |
| POST `/plots/overlap` | `{ geometry, plotId? }`. Returns area in rai and intersections, including percentage of the input (`percentA`), percentage of the other plot (`percentB`), and duplicate-geometry flag. `plotId` excludes that plot while editing. |
| POST `/plots/import` | `{ mode: "preview" or "commit", filename, collection }`. A GeoJSON FeatureCollection with Polygon/MultiPolygon features and `properties` carrying `district`, `farmerId`, and optional `reason`. The server allocates the public Plot ID on commit. Preview codes are provisional. Preview returns counts, row errors, and the first 50 rows. Commit inserts valid rows and returns `jobId` and inserted plot IDs. |
| GET `/transactions` | Filters `seasonId`, `type`, `status`, `supplierId`, `plotId`, `lotId`, `duplicate`, `from`, `to`. Response includes supplier/plot/lot labels, document hash, duplicate peers, stored status and effective status. |
| GET `/transactions/:id` | Transaction detail with linked correction history. |
| POST `/transactions/preview` | Purchase, transfer or intake payload. Returns warning codes, over-quota quantity where applicable, policy block and document hash. |
| POST `/transactions` | Same payload as preview. Creates a transaction plus its related quota/ledger movements. Requires `acknowledgeWarnings: true` for ineligibility, over-quota or missing-source warnings. |
| POST `/transactions/import` | `{ mode: "preview" or "commit", filename, csv, acknowledgeWarnings? }`. Returns counts, up to 50 preview rows, and row errors. Commit returns `jobId` and inserted IDs. Replaying the same normalized external reference and record reports `SKIPPED`. A different record with that reference reports a row conflict. |
| POST `/transactions/:id/corrections` | `{ kind, reason, weightKg?, occurredAt?, externalRef?, acknowledgeWarnings? }`. Kinds are `CANCELLATION` (remaining quantity derived), `RETURN` (positive kg), and `ADJUSTMENT` (signed kg). |
| POST `/transactions/:id/approve` | An ADMIN or OFFICER other than the proposer approves a pending adjustment with `{ reason, acknowledgeWarnings? }`. |
| POST `/transactions/:id/duplicate` | An ADMIN or OFFICER records `{ decision: "DISTINCT" or "DUPLICATE", reason, acknowledgeWarnings? }`. Quota and stock effects for suspected duplicate purchases are held until adjudicated as distinct. |
| GET `/quota` | Filters `seasonId`, `plotId`, and `eligibility`. Returns theoretical cap, approved quota, gross sales, returns, net consumed, remaining, utilisation (nullable when approved kg is zero), `overQuota` (net above theoretical cap), `ineligibleSales`, `provisionalSales`, `eligibilityLabel`, and policy version. Totals include `pendingEligibilityPlotSeasons`. |
| GET `/ledger` | Filters `seasonId`, `level=PLOT\|SUPPLIER\|LOT\|SEASON`, `id`, `timeline=true`. Rows carry opening, verified in, out, losses, adjustments, available, variance and status. |
| POST `/ledger` | An ADMIN or OFFICER sends `{ lotId, movement, quantityKg, occurredAt, reason }`. OPENING and LOSS post a ledger entry. ADJUSTMENT creates a pending request. |
| PATCH `/ledger` | An ADMIN or OFFICER other than the proposer sends `{ adjustmentId, reason }` to approve and post the adjustment. Use `GET /ledger?pending=true` to list pending requests. |
| GET / POST `/lots` | List with `seasonId` and `holderId` filters. Create with `{ code, holderId, seasonId }`. |
| GET `/trace/search` | Search plots, transactions, lots and factory intakes, optionally by `seasonId`. Returns IDs and kind for the graph query. |
| GET `/trace` | `kind=PLOT\|TRANSACTION\|LOT\|INTAKE`, `id`, optional `seasonId`. Returns graph root, nodes (including lane), typed edges with kg and broken flag, and mass-balance attribution `{ plotId, kg, sharePct }`. Null plot means unknown or outside the permitted scope. |
| GET `/anomalies` | Filters `type`, `status`, `severity`, `seasonId`, `district`, `plotId`. The default list and type counts cover anomalies. Use `type=MODEL_REVIEW_REQUIRED` to read AMBER review items. Rows include investigation ID, structured evidence and experimental flag. |
| GET / PATCH `/anomalies/:id` | Get a scoped case or update it with `{ status, reason, confirm? }` as ADMIN or OFFICER. `IN_INVESTIGATION` creates an investigation. For `DEFORESTATION_RISK`, requesting `RESOLVED_CONFIRMED` first stores a proposal. A different ADMIN or OFFICER sends the same status with `confirm: true` to confirm it. |
| POST `/anomalies/run` | An ADMIN or OFFICER supplies `{ seasonId? }` and receives detected, inserted and risk-assessment counts. |
| GET `/risk` | Latest assessment per plot and season. Filters `seasonId`, `plotId` and `level`. Includes reason points, evidence references, version and open case IDs directly linked to the plot. |
| GET `/validation` | Returns the latest run for the caller's organization. Add `runs=paired` for both entries of the most recent completed CLI batch, ordered by RNG seed. Each entry includes dataset, revision, timestamp, metrics and targets. Paired entries share `batchId` and carry `rngSeed`. |
| POST `/validation` | Admin sends `{}` to score the current organization snapshot. The CLI creates the two clean seeded benchmark runs shown under Reports. |

## Creating and importing transactions

Required JSON keys are `type`, `seasonId`, `supplierId`, `occurredAt`, and `weightKg`. Optional fields are `counterpartyId`, `sourcePlotId`, `lotId`, `sourceLotId`, `targetLotId`, `vehicleId`, `moisturePct`, `externalRef`, and `documentNumber`.

- `PURCHASE` uses the receiving collector as `supplierId`. The registered plot, when supplied, belongs to that collector's farmer. The lot defaults to a new collector lot.
- A provisional purchase on a `PENDING_REVIEW` plot uses the same theoretical yield cap as an eligible plot. Preview returns `SALES_ON_PENDING_PLOT` with the label “ยังไม่ยืนยันสิทธิ์”. The label alone requires no acknowledgement. The approved quota remains 0 until eligibility is confirmed.
- Cumulative net purchases over the theoretical cap produce `YIELD_MISMATCH`. Severity is LOW below 10% over, MEDIUM from 10% to below 20%, and HIGH from 20%. Sales on `NOT_ELIGIBLE` or `SUSPENDED` plots, or on plots with a latest RED model result, produce the separate `SALES_ON_INELIGIBLE_PLOT` anomaly. Either case can exist independently. A provisional sale adds 10 risk points per plot and season under the default policy.
- On the next detection run after upgrading, cases from the old low-confidence and ineligible-sale rules become historical records. The run audits the affected case IDs.
- `TRANSFER` uses the sending supplier and its source `lotId`, plus the recipient as `counterpartyId`. The recipient lot defaults to a new lot. An explicit `targetLotId` supports merging into an existing lot. Sending parts into separate lots creates a split in the graph.
- `INTAKE` uses the factory as `supplierId` and its receiving `lotId` if supplied. Send `sourceLotId` and its holder as `counterpartyId` to connect the sender. An omitted source stays visible as a broken link.
- Three decimals are supported for kg and two for moisture percentage. `documentNumber` fingerprints supplier, transaction type and normalized document number. When missing it fingerprints the normalized event fields. A different external reference can still be a suspected duplicate.
- The CSV uses the JSON field names as headers, requires `externalRef` on each row, and handles up to 20,000 data rows within the body limit. For example, a minimal purchase header is `type,seasonId,supplierId,occurredAt,weightKg,externalRef,sourcePlotId`. Use exact UUIDs from list responses.

Errors are JSON `{ error }` in Thai. Typical statuses are 400 for invalid input, 401 for missing session, 403 for permissions, 404 for out-of-scope resources, 409 for conflicts, 413 for oversized uploads, 415 for unsupported content type, 422 for business rules and 429 for rate limits. A preview is advisory. Commit checks policy and current data again under the write lock.
