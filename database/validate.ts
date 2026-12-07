import { randomBytes } from "node:crypto";
import path from "node:path";
import { loadEnvConfig } from "@next/env";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { createDatabase, repoRoot, type Database } from "../apps/web/src/server/db/client";
import { organizations, users, userRoles } from "../apps/web/src/server/db/schema";
import { gitRevision, storeValidationPair, validateProduct } from "../apps/web/src/server/validation/service";
import { migrateDatabase } from "./migrate";
import { seedDatabase } from "./seed";
import { demoSeed, independentSeed } from "./seed-scenarios";

async function adminContext(db: Database, slug: string) {
  const [admin] = await db.select({ id: users.id, name: users.name, organizationId: users.organizationId, supplierId: users.supplierId })
    .from(organizations).innerJoin(users, and(eq(users.organizationId, organizations.id), eq(users.active, true)))
    .innerJoin(userRoles, and(eq(userRoles.userId, users.id), eq(userRoles.organizationId, organizations.id), eq(userRoles.role, "ADMIN")))
    .where(eq(organizations.slug, slug)).orderBy(users.id).limit(1);
  if (!admin) throw new Error("Organization needs an active admin; run npm run db:seed for the demo dataset");
  return { actor: { ...admin, roles: ["ADMIN" as const], sessionId: admin.id }, provenance: "SYNTHETIC" as const };
}

async function runSeed(rngSeed: number, dataset: string, gitSha: string) {
  const scratch = createDatabase({ url: "", dataDir: "memory://" });
  try {
    await migrateDatabase(scratch);
    const counts = await seedDatabase(scratch.db, randomBytes(24).toString("base64url"), rngSeed);
    const run = await validateProduct(scratch.db, await adminContext(scratch.db, "woodsense-demo"), gitSha);
    return { dataset, rngSeed, createdAt: run.createdAt, gitSha, metrics: run.metrics, counts };
  } finally {
    await scratch.close();
  }
}

function printRun({ dataset, rngSeed, createdAt, gitSha, metrics, counts }: Awaited<ReturnType<typeof runSeed>>, id: string) {
  console.log("Dataset:", dataset, "Seed:", rngSeed);
  console.log("Run:", createdAt.toISOString(), "Git:", gitSha, "ID:", id);
  console.log("Seed counts:", JSON.stringify(counts));
  console.log("Type                              TP    FP    FN  Precision    Recall  Target");
  const format = (value: number | null) => (value === null ? "n/a" : value.toFixed(4)).padStart(10);
  const count = (value: number) => String(value).padStart(6);
  for (const { type, tp, fp, fn, precision, recall, pass } of [
    ...metrics.types, { type: "OVERALL (micro)", ...metrics.overall },
  ]) console.log(type.padEnd(32) + count(tp) + count(fp) + count(fn) + format(precision) + format(recall) + "  " + (pass ? "PASS" : "FAIL"));
}

async function main() {
  loadEnvConfig(path.join(repoRoot, "apps", "web"), true);
  const connection = createDatabase();
  try {
    const slug = z.string().min(1).max(100).parse(process.argv[2] ?? "woodsense-demo");
    const ctx = await adminContext(connection.db, slug);
    const gitSha = gitRevision();
    const demo = await runSeed(demoSeed, "Demo seed", gitSha);
    const independent = await runSeed(independentSeed, "Independent seed", gitSha);
    const omitCounts = ({ dataset, rngSeed, createdAt, gitSha, metrics }: typeof demo) => ({ dataset, rngSeed, createdAt, gitSha, metrics });
    const rows = await storeValidationPair(connection.db, ctx, [omitCounts(demo), omitCounts(independent)]);
    console.log("Validation batch:", rows[0].batchId);
    printRun(demo, rows.find((row) => row.rngSeed === demoSeed)!.id);
    printRun(independent, rows.find((row) => row.rngSeed === independentSeed)!.id);
    console.log("Targets: precision >= 0.70, recall >= 0.80");
  } finally {
    await connection.close();
  }
}

main().catch((error) => {
  let cause: unknown = error;
  let unmigrated = false;
  const seen = new Set<Error>();
  while (cause instanceof Error && !seen.has(cause)) {
    seen.add(cause);
    const code = "code" in cause && typeof cause.code === "string" && /^[A-Z0-9]{5}$/.test(cause.code) ? cause.code : "";
    unmigrated ||= code === "42P01" || code === "42703";
    console.error([code, cause.message.split("\n")[0]].filter(Boolean).join(" "));
    cause = cause.cause;
  }
  if (!seen.size) console.error("Validation failed");
  if (unmigrated) console.error("Database schema is missing or outdated. Run npm run db:migrate");
  process.exitCode = 1;
});
