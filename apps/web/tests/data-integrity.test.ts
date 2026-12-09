import { randomBytes } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, expect, it } from "vitest";
import { ZodError } from "zod";
import { refreshDetection } from "@/server/anomaly/service";
import { createDatabase } from "@/server/db/client";
import { anomalyCases, stockLedger } from "@/server/db/schema";
import { addLedgerEntry } from "@/server/ledger/service";
import { importTransactions } from "@/server/transactions/import";
import { createLot, createTransaction, previewTransaction } from "@/server/transactions/service";
import { validateProduct } from "@/server/validation/service";
import { migrateDatabase } from "../../../database/migrate";
import { seedDatabase, seedUuid } from "../../../database/seed";

const connection = createDatabase({ url: "", dataDir: "memory://" });
const db = connection.db;
const admin = { actor: {
  id: seedUuid("user:ADMIN"), name: "Admin", organizationId: seedUuid("organization"),
  supplierId: null, roles: ["ADMIN" as const], sessionId: seedUuid("data-integrity-test"),
} };
const seasonId = seedUuid("season:2025-main");
const collector = seedUuid("collector:0");
const network = seedUuid("network:0");
const factory = seedUuid("factory");
const occurredAt = "2025-06-07T12:34:56+07:00";
const purchase = { type: "PURCHASE", seasonId, supplierId: collector, weightKg: 1, acknowledgeWarnings: true };
const ledgerInput = { movement: "OPENING", quantityKg: 1, reason: "Data integrity fixture" };
const makeLot = (code: string, holderId = collector) => createLot(db, admin, { code, holderId, seasonId });

beforeAll(async () => {
  await migrateDatabase(connection);
  await seedDatabase(db, randomBytes(18).toString("base64url"));
});
afterAll(() => connection.close());

it("R10 counts a still-detected synthetic finding after its case closes", async () => {
  const before = await validateProduct(db, admin, "fixture");
  expect(before.metrics.overall).toMatchObject({ tp: 112, fp: 0, fn: 0, pass: true });
  const [closed] = await db.select().from(anomalyCases).where(and(
    eq(anomalyCases.type, "DEFORESTATION_RISK"), eq(anomalyCases.provenance, "SYNTHETIC"),
  )).limit(1);
  await db.update(anomalyCases).set({ status: "CLOSED" }).where(eq(anomalyCases.id, closed.id));

  const after = await validateProduct(db, admin, "fixture");
  expect(after.metrics).toEqual(before.metrics);
  expect(await db.select({ status: anomalyCases.status }).from(anomalyCases).where(eq(anomalyCases.id, closed.id)))
    .toEqual([{ status: "CLOSED" }]);
});

it("R10 ignores an open synthetic case that is absent from the current findings", async () => {
  await db.insert(anomalyCases).values({
    organizationId: admin.actor.organizationId, provenance: "SYNTHETIC", code: "STALE-FIXTURE",
    type: "DEFORESTATION_RISK", severity: "HIGH", reasonCode: "ML_RED", explanationTh: "Stale fixture",
    relatedEntities: {}, evidence: [], detectedAt: new Date(), dedupeKey: "DEFORESTATION_RISK:stale:ALL",
  });
  const run = await validateProduct(db, admin, "fixture");
  expect(run.metrics.overall.fp).toBe(0);
});

it("R06 accepts both purchases and ledger entries at 00:30 on the Bangkok season start", async () => {
  const lot = await makeLot("SEASON-START");
  const occurredAt = "2025-05-01T00:30:00+07:00";
  await expect(previewTransaction(db, admin.actor, { ...purchase, occurredAt })).resolves.toHaveProperty("blocked", false);
  await expect(addLedgerEntry(db, admin, { ...ledgerInput, lotId: lot.id, occurredAt }, refreshDetection))
    .resolves.toMatchObject({ lotId: lot.id, occurredAt: new Date("2025-04-30T17:30:00Z") });
});

it("R06 rejects both purchases and ledger entries at 00:30 after the Bangkok season end", async () => {
  const lot = await makeLot("SEASON-END");
  const occurredAt = "2025-11-01T00:30:00+07:00";
  await expect(previewTransaction(db, admin.actor, { ...purchase, occurredAt })).rejects.toMatchObject({ status: 422 });
  await expect(addLedgerEntry(db, admin, { ...ledgerInput, lotId: lot.id, occurredAt }, refreshDetection))
    .rejects.toMatchObject({ status: 422 });
});

it("R07 rejects a positive purchase that converts to zero grams and accepts one gram", async () => {
  expect(() => createTransaction(db, admin, { ...purchase, occurredAt, weightKg: 0.000001 })).toThrow(ZodError);
  const result = await createTransaction(db, admin, { ...purchase, occurredAt, weightKg: 0.001 });
  expect(result.transaction.weightKg).toBe("0.001");
});

it.each(["TRANSFER", "INTAKE"] as const)("R08 rejects a changed linked lot on repeated %s rows", async (type) => {
  const firstSource = await makeLot(type + "-SOURCE");
  const secondSource = await makeLot(type + "-SOURCE-2");
  const firstTarget = await makeLot(type + "-TARGET", type === "TRANSFER" ? network : factory);
  const secondTarget = await makeLot(type + "-TARGET-2", type === "TRANSFER" ? network : factory);
  const first = type === "TRANSFER" ? [collector, network, firstSource.id, "", firstTarget.id]
    : [factory, collector, firstTarget.id, firstSource.id, ""];
  const different = type === "TRANSFER" ? [collector, network, firstSource.id, "", secondTarget.id]
    : [factory, collector, firstTarget.id, secondSource.id, ""];
  const common = [type, seasonId, occurredAt, 1, "DUP-" + type, "DOC-" + type];
  const csv = [
    "type,seasonId,occurredAt,weightKg,externalRef,documentNumber,supplierId,counterpartyId,lotId,sourceLotId,targetLotId",
    [...common, ...first].join(","),
    [...common, ...different].join(","),
    [...common, ...first].join(","),
  ].join("\n");
  const input = { filename: "lot-duplicate.csv", csv, acknowledgeWarnings: true };
  const preview = await importTransactions(db, admin, { ...input, mode: "preview" });
  const commit = await importTransactions(db, admin, { ...input, mode: "commit" });

  expect(commit.preview.map(({ status }) => status)).toEqual(["INSERTED", "INVALID", "SKIPPED"]);
  expect(preview.preview.map(({ status }) => status)).toEqual(["VALID", "INVALID", "SKIPPED"]);
});

it.each(["UPDATE", "DELETE"] as const)("R14 blocks %s on an existing ledger movement", async (operation) => {
  const ledgerId = seedUuid("opening:" + seedUuid("collector-lot:2:0"));
  const [movement] = await db.select().from(stockLedger).where(eq(stockLedger.id, ledgerId));
  expect(movement).toBeDefined();
  const change = operation === "UPDATE"
    ? db.update(stockLedger).set({ quantityKg: "1" }).where(eq(stockLedger.id, ledgerId))
    : db.delete(stockLedger).where(eq(stockLedger.id, ledgerId));
  await expect(change.execute().catch((error: Error) => { throw error.cause ?? error; }))
    .rejects.toThrow("Table stock_ledger is append-only");
  expect(await db.select().from(stockLedger).where(eq(stockLedger.id, ledgerId))).toEqual([movement]);
});
