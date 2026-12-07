# WoodSense TRL4 product validation (draft)

## Reproduce the benchmark

Use an empty `DATABASE_URL` for local PGlite. Set `SEED_DEMO_PASSWORD` in `apps/web/.env.local` for the demo accounts. For a workspace with an earlier demo, set `PGLITE_DATA_DIR=.data/pglite-b02b` in that file to use a new local database and preserve the earlier data.

```text
npm run db:migrate
npm run db:seed
npm run validate
```

The CLI seeds two separate in-memory PGlite databases with the same schema and rules, closes both after scoring, then saves both results together in the configured database. Read the latest completed pair in Reports or from `GET /api/validation?runs=paired`. The ordinary `db:seed` command uses the demo RNG seed and also populates anomaly cases and risk assessments for the app.

| Dataset | RNG seed | Purpose |
| --- | ---: | --- |
| Demo seed | 20261206 | Reproducible demo baseline |
| Independent seed | 20261219 | Fresh database with different scenario positions, plot geometry, shared-phone groups, and purchase/intake slots |

## Injection plan and scoring

| Positive scenario | Count per seed | Match key |
| --- | ---: | --- |
| Synthetic MOCK RED | 13 | Plot |
| Overlapping synthetic plots | 13 | Unordered pair of plots |
| Net purchases above theoretical yield | 13 | Plot and season |
| Repeated purchase document | 13 | Later purchase and season |
| Stock outflow above available balance | 12 | Intake and season |
| Intake with missing parent lot | 12 | Intake and season |
| Synthetic MOCK NO_RESULT | 12 | Plot |
| Shared synthetic contact for three farmers | 12 | Unordered group of farmer IDs |
| Purchase from a RED, suspended or ineligible plot | 12 | Plot and season |

The scenario RNG chooses injection positions before fixture generation. Those positions supply the positive labels. The benchmark also contains normal provisional purchases and small synthetic plots with geometry-only AMBER results. About 60% of GREEN plots are pre-verified. Each season assigns 80% of purchases to eligible plots. Forestix training results remain OFFLINE and their model cases, training labels and AMBER review items are outside scoring. Product sales and yield scenario labels refer to synthetic plots.

Validation compares deduplicated open synthetic anomaly keys against the stored injection labels. Per-type precision is TP / (TP + FP) and recall is TP / (TP + FN). Overall metrics use the sums of TP, FP, and FN. An empty denominator produces an undefined metric. TRL4 product targets are overall precision ≥ 0.70 and recall ≥ 0.80. The CLI prints the per-type results, micro-averaged results, thresholds, row counts and git revision for each run.

## Limits

The scenarios and the detectors share authorship. The second RNG seed changes placements and generated data while using the same scenario families. This measures whether the product rules recover known synthetic cases under reseeding. Field precision and recall, commercial data representativeness, and Forestix model performance require their own evaluations. Forestix blind-test results are maintained by the Forestix team.
