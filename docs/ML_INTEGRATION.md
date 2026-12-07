# Forestix integration in WoodSense

WoodSense reads Forestix through the B-01 adapter. The application stores the original result as an append-only `ml_analysis_results` row and reads the latest result per plot. A human decision updates its own record and eligibility layer. Approved buying quota depends on that eligibility and the procurement policy, with cap calculated in kg per rai.

| Mode | Data and behavior |
| --- | --- |
| `OFFLINE` | Uses the 93 training predictions and SVG evidence from Forestix revision `a3dd914`. It requires the known plot code, original training boundary and supported cutoff. A missing prediction or changed training boundary produces `NO_RESULT`. |
| `MOCK` | Runs deterministic triage and attaches `MOCK` provenance. The baseline is GREEN for ordinary geometry or AMBER for a small plot. The seed injection plan supplies explicit RED and NO_RESULT scenarios. |
| `LIVE` | The adapter interface is in place. Verification awaits an actual Forestix HTTP endpoint under D-004. |

Use the existing jobs API to enqueue analysis and poll its state. Training plots use the OFFLINE adapter. Successful jobs append a result and refresh cases and risk assessments. A terminal failure also refreshes cases and risk assessments. The plot API exposes geometry version and staleness so the UI can show when a result predates a new boundary. SVG evidence is delivered through the scoped evidence API. The model result carries its source version and provenance.

## Signals used by B-02

- A current RED result raises `DEFORESTATION_RISK`. AMBER from low confidence, small geometry, or a change near the cutoff raises a `MODEL_REVIEW_REQUIRED` item in the review queue. Review items are outside anomaly precision and recall.
- `INSUFFICIENT_DATA` is an anomaly for NO_RESULT, missing or invalid geometry, a result predating a boundary edit, or a terminal FAILED job. A plot awaiting its first result can have an `INSUFFICIENT_DATA` risk level without an open anomaly. Scores at or above the HIGH threshold remain HIGH.
- Quota, overlap, duplicate transactions, lots and stock rules use business records. Risk scores include reason codes, versioned points and evidence references. The numeric risk score and identity/GPS detectors are experimental.
- `IDENTITY_GPS_ANOMALY` uses synthetic shared-phone groups larger than two, or synthetic vehicle signals in the versioned `synthetic_vehicle_gps` settings row. A GPS example contains `vehicleId`, `transactionId`, longitude, latitude, district and `[west, south, east, north]` test bounds. Both the vehicle and transaction must have synthetic provenance.

## Reproducing the product validation

Run `npm run db:migrate`, `npm run db:seed`, then `npm run validate` from the repository root with local PGlite configured. The CLI runs the demo and independent scenarios in separate fresh PGlite databases and records both as one batch in the configured database. The console, Reports page and `GET /api/validation?runs=paired` read the same computed metrics. An undefined metric is stored as `null` and prints as `n/a`. See [TRL4 validation](TRL4_VALIDATION.md) for seeds, matching rules and limitations.

Forestix blind-test metrics belong to the Forestix team. The dataset used by the B-02 command consists of the embedded WoodSense synthetic cases. Forestix training `ML_REFERENCE` labels are excluded from product validation and are never an input to detectors. See D-004 and D-009 through D-012 in the project decisions.
