import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { and, asc, desc, eq, inArray, isNotNull, ne } from "drizzle-orm";
import { anomalyTypes } from "../../shared/domain";
import { findingKey, type AnomalyType } from "../anomaly/detectors";
import { openStatuses, refreshDetection } from "../anomaly/service";
import { orgScope, requireRole, type SessionUser } from "../auth/access";
import { repoRoot, type Database } from "../db/client";
import { anomalyCases, groundTruthLabels, validationRuns } from "../db/schema";
import { audit, mutate, ownedBy, type Mutation, type Reader } from "../domain/context";

export const validationTargets = { precision: 0.7, recall: 0.8 };
export type CaseKey = { type: AnomalyType; key: string };

function metrics(tp: number, fp: number, fn: number) {
  const precision = tp + fp ? tp / (tp + fp) : null;
  const recall = tp + fn ? tp / (tp + fn) : null;
  return { tp, fp, fn, precision, recall,
    pass: precision !== null && recall !== null && precision >= validationTargets.precision && recall >= validationTargets.recall };
}

export function compareCases(predicted: CaseKey[], expected: CaseKey[]) {
  const types = anomalyTypes.map((type) => {
    const actual = new Set(predicted.filter((row) => row.type === type).map(({ key }) => key));
    const truth = new Set(expected.filter((row) => row.type === type).map(({ key }) => key));
    const found = [...actual].filter((key) => truth.has(key)).length;
    return { type, ...metrics(found, actual.size - found, truth.size - found) };
  });
  const overall = metrics(types.reduce((n, row) => n + row.tp, 0), types.reduce((n, row) => n + row.fp, 0),
    types.reduce((n, row) => n + row.fn, 0));
  return { types, overall, targets: validationTargets };
}
type ProductMetrics = ReturnType<typeof compareCases>;
type ValidationPairEntry = Pick<typeof validationRuns.$inferSelect, "dataset" | "gitSha" | "createdAt">
  & { rngSeed: number; metrics: ProductMetrics };

export function gitRevision() {
  if (process.env.VERCEL_GIT_COMMIT_SHA) return process.env.VERCEL_GIT_COMMIT_SHA;
  try {
    return execFileSync("git", ["rev-parse", "HEAD"], { cwd: repoRoot, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  } catch { return "unavailable"; }
}

export function validateProduct(db: Database, ctx: Mutation, gitSha = gitRevision()) {
  return mutate(db, ctx, ["ADMIN"], async (tx) => {
    const { actor } = ctx;
    await refreshDetection(tx, ctx);
    const [predicted, labels] = await Promise.all([
      tx.select({ type: anomalyCases.type, key: anomalyCases.dedupeKey }).from(anomalyCases).where(and(
        orgScope(anomalyCases.organizationId, actor), inArray(anomalyCases.status, openStatuses), eq(anomalyCases.provenance, "SYNTHETIC"),
        inArray(anomalyCases.type, anomalyTypes),
      )),
      tx.select().from(groundTruthLabels).where(and(orgScope(groundTruthLabels.organizationId, actor),
        eq(groundTruthLabels.provenance, "SYNTHETIC"), ne(groundTruthLabels.type, "ML_REFERENCE"))),
    ]);
    const expected = labels.flatMap((row): CaseKey[] => {
      if (row.type === "ML_REFERENCE") return [];
      const extra = row.expected as { otherPlotId?: string; farmerId?: string; farmerIds?: string[] };
      let ids = row.type === "YIELD_MISMATCH" || row.type === "SALES_ON_INELIGIBLE_PLOT" ? [row.plotId] : [row.transactionId ?? row.plotId];
      if (row.type === "POLYGON_OVERLAP" && extra.otherPlotId) ids.push(extra.otherPlotId);
      if (row.type === "IDENTITY_GPS_ANOMALY" && (extra.farmerId || extra.farmerIds)) {
        ids = extra.farmerIds ?? [extra.farmerId!];
      }
      // A malformed legacy label remains a false negative and is never dropped from scoring.
      return [{ type: row.type, key: findingKey(row.type, ids.every(Boolean) ? ids as string[] : [row.id], row.seasonId) }];
    });
    const value = compareCases(predicted.filter((row): row is CaseKey => row.type !== "MODEL_REVIEW_REQUIRED"), expected);
    const [run] = await tx.insert(validationRuns).values({
      ...ownedBy(ctx), provenance: "SYNTHETIC", gitSha,
      dataset: "Current organization snapshot · open synthetic anomaly cases",
      metrics: value,
    }).returning();
    await audit(tx, ctx, "VALIDATE_PRODUCT", "validation_runs", run.id, run);
    return { ...run, metrics: value };
  });
}

export function storeValidationPair(db: Database, ctx: Mutation, pair: [ValidationPairEntry, ValidationPairEntry]) {
  return mutate(db, ctx, ["ADMIN"], async (tx) => {
    const batchId = randomUUID();
    const rows = await tx.insert(validationRuns).values(pair.map((entry) => ({
      ...ownedBy(ctx), ...entry, batchId, provenance: "SYNTHETIC" as const,
    }))).returning();
    for (const row of rows) await audit(tx, ctx, "VALIDATE_PRODUCT", "validation_runs", row.id, row);
    return rows;
  });
}

export const validationReaders = ["ADMIN", "COMPLIANCE_OFFICER", "REVIEWER", "FACTORY", "VIEWER"] as const;
export async function latestValidation(db: Reader, actor: SessionUser) {
  requireRole(actor, validationReaders);
  const [run] = await db.select().from(validationRuns).where(orgScope(validationRuns.organizationId, actor))
    .orderBy(desc(validationRuns.createdAt), desc(validationRuns.id)).limit(1);
  return run ?? null;
}

export async function latestValidationPair(db: Reader, actor: SessionUser) {
  requireRole(actor, validationReaders);
  const scope = orgScope(validationRuns.organizationId, actor);
  const [latest] = await db.select({ batchId: validationRuns.batchId }).from(validationRuns)
    .where(and(scope, isNotNull(validationRuns.batchId)))
    .orderBy(desc(validationRuns.createdAt), desc(validationRuns.id)).limit(1);
  if (!latest?.batchId) return [];
  const rows = await db.select().from(validationRuns).where(and(scope, eq(validationRuns.batchId, latest.batchId)))
    .orderBy(asc(validationRuns.rngSeed));
  return rows.map((row) => ({ ...row, metrics: row.metrics as ProductMetrics }));
}
