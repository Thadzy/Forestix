import { randomBytes } from "node:crypto";
import { and, eq } from "drizzle-orm";
import sharp from "sharp";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { migrateDatabase } from "../../../database/migrate";
import { seedDatabase, seedUuid } from "../../../database/seed";
import { detect, findingKey } from "@/server/anomaly/detectors";
import { runDetection } from "@/server/anomaly/service";
import { createDatabase } from "@/server/db/client";
import { anomalyCases, yieldQuotas } from "@/server/db/schema";
import type { Mutation } from "@/server/domain/context";
import { commerce, registry } from "@/server/domain/data";
import { procurement } from "@/server/domain/policy";
import { readPhoto } from "@/server/review/read";
import { recordVisit } from "@/server/review/service";
import { visitPhoto } from "@/server/review/photo";
import { importTransactions } from "@/server/transactions/import";
import { createTransaction } from "@/server/transactions/service";

const connection = createDatabase({ url: "", dataDir: "memory://" });
if (connection.kind !== "pglite") throw new Error("Expected local PGlite");
const { db } = connection;
const ctx: Mutation = { actor: {
  organizationId: seedUuid("organization"), id: seedUuid("user:ADMIN"), name: "Seed admin",
  roles: ["ADMIN"], supplierId: null, sessionId: seedUuid("user:ADMIN"),
} };
const fixture = () => sharp({ create: { width: 64, height: 32, channels: 3, background: "green" } });
const photo = (bytes: Buffer) => new File([new Uint8Array(bytes)], "field.jpg", { type: "image/jpeg" });

beforeAll(async () => {
  await migrateDatabase(connection);
  await seedDatabase(db, randomBytes(24).toString("base64url"));
});
afterAll(() => connection.close());

async function purchase() {
  const reg = await registry(db, ctx.actor);
  const plot = reg.plots.find((row) => row.procurementEligibility === "ELIGIBLE" && row.farmer?.supplierId)!;
  const season = reg.seasons[0];
  return { type: "PURCHASE", seasonId: season.id, supplierId: plot.farmer!.supplierId!,
    sourcePlotId: plot.id, occurredAt: season.startsOn + "T08:00:00Z", acknowledgeWarnings: true };
}

it("matches full seed detection for the same purchase while loading registry by plot ID", async () => {
  const input = await purchase();
  const prior = new Set((await db.select({ key: anomalyCases.dedupeKey }).from(anomalyCases)).map(({ key }) => key));
  const logger = (db as unknown as { session: { options: { logger: { logQuery: (query: string) => void } } } }).session.options;
  const oldLogger = logger.logger;
  const queries: string[] = [];
  logger.logger = { logQuery: (query) => queries.push(query) };
  try {
    await createTransaction(db, ctx, { ...input, weightKg: 1_000_000, documentNumber: "SCOPED-DETECTION" });
  } finally {
    logger.logger = oldLogger;
  }
  const findings = (await db.select().from(anomalyCases)).filter(({ dedupeKey }) => !prior.has(dedupeKey));
  expect(findings).toEqual(expect.arrayContaining([expect.objectContaining({ type: "YIELD_MISMATCH", plotId: input.sourcePlotId })]));
  const [reg, data, policy] = await Promise.all([registry(db, ctx.actor), commerce(db, ctx.actor), procurement(db, ctx.actor)]);
  const full = detect(reg, data, policy).map((row) => ({
    dedupeKey: findingKey(row.type, row.subjects, row.seasonId), severity: row.severity,
    reasonCode: row.reasonCode, relatedEntities: row.relatedEntities, evidence: row.evidence,
  })).filter(({ dedupeKey }) => !prior.has(dedupeKey));
  expect(findings.map(({ dedupeKey, severity, reasonCode, relatedEntities, evidence }) =>
    ({ dedupeKey, severity, reasonCode, relatedEntities, evidence }))).toEqual(full);
  await expect(runDetection(db, ctx, { seasonId: input.seasonId })).resolves.toMatchObject({ created: 0, riskWritten: 0 });
  const plotReads = queries.filter((query) => /from "plots" where /i.test(query));
  expect(plotReads).toEqual(expect.arrayContaining([expect.stringMatching(/"plots"\."id" in/i)]));
  expect(plotReads.every((query) => /"plots"\."id" in/i.test(query))).toBe(true);
});

it("reports a failed chunk and resumes the CSV without consuming quota twice", async () => {
  const row = await purchase();
  const quota = () => db.select({ used: yieldQuotas.consumedKg }).from(yieldQuotas).where(and(
    eq(yieldQuotas.plotId, row.sourcePlotId), eq(yieldQuotas.seasonId, row.seasonId),
  )).then(([value]) => Number(value?.used ?? 0));
  const before = await quota();
  const total = 251;
  const csv = [
    "type,seasonId,supplierId,sourcePlotId,occurredAt,weightKg,externalRef,documentNumber",
    ...Array.from({ length: total }, (_, i) =>
      [row.type, row.seasonId, row.supplierId, row.sourcePlotId, row.occurredAt, 1, "CHUNK-" + i, "CHUNK-" + i].join(",")),
  ].join("\n");
  const input = { filename: "chunks.csv", csv, acknowledgeWarnings: true };
  const preview = await importTransactions(db, ctx, { ...input, mode: "preview" });
  const original = db.transaction.bind(db);
  const spy = vi.spyOn(db, "transaction").mockImplementationOnce(original)
    .mockRejectedValueOnce(new Error("Injected transaction failure"));
  try {
    await expect(importTransactions(db, ctx, { ...input, mode: "commit" })).resolves.toMatchObject({
      total, rowsDone: 250, inserted: 250, chunkFailures: [{ firstRow: 252, lastRow: 252 }],
    });
  } finally { spy.mockRestore(); }
  expect(await quota()).toBe(before + 250);
  await expect(importTransactions(db, ctx, { ...input, mode: "commit" })).resolves.toMatchObject({
    total, rowsDone: total, inserted: preview.valid - 250, invalid: preview.invalid, skipped: 250, chunkFailures: [],
  });
  await expect(importTransactions(db, ctx, { ...input, mode: "commit" })).resolves.toMatchObject({
    rowsDone: total, inserted: 0, skipped: total,
  });
  expect(await quota()).toBe(before + total);
});

it("rejects a JPEG truncated after its valid header", async () => {
  const jpeg = await fixture().jpeg().toBuffer();
  await expect(visitPhoto(photo(jpeg.subarray(0, jpeg.length - 20)))).rejects.toMatchObject({ status: 415 });
});

it("rejects a photo over 40 million pixels before decoding", async () => {
  const jpeg = await sharp({ create: { width: 8_000, height: 5_001, channels: 3, background: "black" } }).jpeg().toBuffer();
  await expect(visitPhoto(photo(jpeg))).rejects.toMatchObject({ status: 413 });
});

it("stores a readable visit photo without its supplied EXIF", async () => {
  const [entry] = await db.select({ id: anomalyCases.id }).from(anomalyCases).where(eq(anomalyCases.status, "NEW")).limit(1);
  const tagged = await fixture().jpeg().withExif({ IFD0: { Artist: "Field device" }, IFD2: {
    GPSLatitudeRef: "N", GPSLatitude: "18/1 0/1 0/1", GPSLongitudeRef: "E", GPSLongitude: "100/1 0/1 0/1",
  } }).toBuffer();
  expect((await sharp(tagged).metadata()).exif).toBeDefined();
  const form = new FormData();
  form.set("visitedOn", "2025-12-08");
  form.set("notes", "EXIF regression test");
  form.set("outcome", "INSUFFICIENT");
  form.set("photo", photo(tagged));
  const visit = await recordVisit(db, ctx, entry.id, form) as { id: string };
  const stored = await readPhoto(db, ctx.actor, visit.id);
  expect(await sharp(stored.bytes).metadata()).toMatchObject({ width: 64, height: 32 });
  expect((await sharp(stored.bytes).metadata()).exif).toBeUndefined();
});

it("strips PNG print density and keeps transparency", async () => {
  const tagged = await sharp({ create: { width: 8, height: 8, channels: 4, background: "#00ff0080" } })
    .png().withDensity(300).toBuffer();
  expect((await sharp(tagged).metadata()).density).toBe(300);

  const sanitized = await visitPhoto(new File([new Uint8Array(tagged)], "field.png", { type: "image/png" }));
  const metadata = await sharp(sanitized!.bytes).metadata();
  expect(metadata).toMatchObject({ width: 8, height: 8, hasAlpha: true });
  expect(metadata.exif).toBeUndefined();
  expect(metadata.density).toBeUndefined();
});
