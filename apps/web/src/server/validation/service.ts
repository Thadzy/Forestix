import { roleCodes } from "../../shared/domain";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { and, asc, desc, eq, isNotNull, lte, ne } from "drizzle-orm";
import { z } from "zod";
import { anomalyTypes } from "../../shared/domain";
import { detect, findingKey, type AnomalyType } from "../anomaly/detectors";
import { orgScope, requireRole, type SessionUser } from "../auth/access";
import { repoRoot, type Database } from "../db/client";
import { groundTruthLabels, systemSettings, validationRuns } from "../db/schema";
import { audit, mutate, ownedBy, type Mutation, type Reader } from "../domain/context";
import { commerce, registry } from "../domain/data";
import { procurement } from "../domain/policy";

const syntheticGps = z.array(z.object({
  vehicleId: z.uuid(), transactionId: z.uuid(), longitude: z.number().min(-180).max(180),
  latitude: z.number().min(-90).max(90), district: z.string(),
  bounds: z.tuple([z.number(), z.number(), z.number(), z.number()]).refine(([a, b, c, d]) => a < c && b < d),
})).max(20_000);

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
    const [reg, data, policy, [gpsSetting], labels] = await Promise.all([
      registry(tx, actor), commerce(tx, actor), procurement(tx, actor),
      tx.select({ value: systemSettings.value }).from(systemSettings).where(and(
        orgScope(systemSettings.organizationId, actor), eq(systemSettings.key, "synthetic_vehicle_gps"),
        eq(systemSettings.provenance, "SYNTHETIC"), lte(systemSettings.effectiveAt, new Date()),
      )).orderBy(desc(systemSettings.version)).limit(1),
      tx.select().from(groundTruthLabels).where(and(orgScope(groundTruthLabels.organizationId, actor),
        eq(groundTruthLabels.provenance, "SYNTHETIC"), ne(groundTruthLabels.type, "ML_REFERENCE"))),
    ]);
    const predicted = detect(reg, data, policy, syntheticGps.parse(gpsSetting?.value ?? []))
      .flatMap(({ type, synthetic, subjects, seasonId }): CaseKey[] =>
        synthetic && type !== "MODEL_REVIEW_REQUIRED" ? [{ type, key: findingKey(type, subjects, seasonId) }] : []);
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
    const value = compareCases(predicted, expected);
    const [run] = await tx.insert(validationRuns).values({
      ...ownedBy(ctx), provenance: "SYNTHETIC", gitSha,
      dataset: "Current organization snapshot · synthetic detector findings",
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

export const validationReaders = roleCodes;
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
