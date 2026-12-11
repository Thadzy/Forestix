import { randomBytes } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, expect, it } from "vitest";
import { createDatabase } from "@/server/db/client";
import { auditLogs, landDocuments, plots, systemSettings, yieldQuotas } from "@/server/db/schema";
import { effectiveEligibility, eligibilityReason } from "@/server/land-documents/eligibility";
import { reviewLandDocument } from "@/server/land-documents/service";
import { salesEligibility } from "@/server/quota/service";
import { migrateDatabase } from "../../../database/migrate";
import { seedDatabase, seedUuid } from "../../../database/seed";

const connection = createDatabase({ url: "", dataDir: "memory://" });
const db = connection.db;
const organizationId = seedUuid("organization");
const officer = { actor: {
  id: seedUuid("user:officer1"), name: "Officer", organizationId, supplierId: null,
  roles: ["OFFICER" as const], sessionId: seedUuid("title-test"),
}, provenance: "SYNTHETIC" as const };
const password = randomBytes(18).toString("base64url");

beforeAll(async () => {
  await migrateDatabase(connection);
  await seedDatabase(db, password);
});
afterAll(() => connection.close());

async function pendingDemo() {
  return db.select({ plot: plots, document: landDocuments }).from(plots)
    .innerJoin(landDocuments, and(eq(landDocuments.plotId, plots.id), eq(landDocuments.status, "PENDING")))
    .where(eq(plots.organizationId, organizationId)).orderBy(plots.code);
}
const quotasOf = (plotId: string) => db.select().from(yieldQuotas).where(eq(yieldQuotas.plotId, plotId));

it("needs a verified land title before a reviewed plot is eligible", () => {
  expect(effectiveEligibility("ELIGIBLE", false)).toBe("PENDING_REVIEW");
  expect(effectiveEligibility("ELIGIBLE", true)).toBe("ELIGIBLE");
  expect(effectiveEligibility("NOT_ELIGIBLE", true)).toBe("NOT_ELIGIBLE");
  expect(effectiveEligibility("PENDING_REVIEW", true)).toBe("PENDING_REVIEW");
  expect(eligibilityReason({ procurementEligibility: "PENDING_REVIEW", reviewEligibility: "ELIGIBLE" }))
    .toBe("ยังไม่มีเอกสารสิทธิ์ที่ยืนยันแล้ว");
});

it("seeds verified titles for eligible plots and leaves two plots waiting for a title", async () => {
  const eligible = await db.select({ id: plots.id }).from(plots)
    .where(and(eq(plots.organizationId, organizationId), eq(plots.procurementEligibility, "ELIGIBLE")));
  const verified = await db.select({ plotId: landDocuments.plotId }).from(landDocuments)
    .where(eq(landDocuments.status, "VERIFIED"));
  const titled = new Set(verified.map(({ plotId }) => plotId));
  expect(eligible.length).toBeGreaterThan(0);
  expect(eligible.every(({ id }) => titled.has(id))).toBe(true);

  const waiting = await pendingDemo();
  expect(waiting).toHaveLength(2);
  for (const { plot } of waiting) {
    expect(plot).toMatchObject({ reviewEligibility: "ELIGIBLE", procurementEligibility: "PENDING_REVIEW" });
    expect(salesEligibility({ ...plot, model: undefined })).toBe("PROVISIONAL");
    for (const quota of await quotasOf(plot.id)) expect(Number(quota.approvedQuotaKg)).toBe(0);
  }
});

it("verifying the title makes the plot eligible and restores its quota", async () => {
  const [{ plot, document }] = await pendingDemo();
  await reviewLandDocument(db, officer, document.id, { status: "VERIFIED" });
  const [after] = await db.select().from(plots).where(eq(plots.id, plot.id));
  expect(after.procurementEligibility).toBe("ELIGIBLE");
  for (const quota of await quotasOf(plot.id)) expect(Number(quota.approvedQuotaKg)).toBe(Number(quota.capKg));
  const logs = await db.select().from(auditLogs).where(and(eq(auditLogs.entityId, plot.id), eq(auditLogs.action, "UPDATE_PLOT_ELIGIBILITY")));
  expect(logs.at(-1)?.after).toMatchObject({ eligibility: "ELIGIBLE", landDocumentId: document.id });
});

it("rejecting the only title keeps the plot waiting", async () => {
  const [{ plot, document }] = await pendingDemo();
  await reviewLandDocument(db, officer, document.id, { status: "REJECTED", reviewNote: "เลขโฉนดไม่ตรงกับแปลง" });
  const [after] = await db.select().from(plots).where(eq(plots.id, plot.id));
  expect(after.procurementEligibility).toBe("PENDING_REVIEW");
});

it("upgrades an older seed in place by adding titles once", async () => {
  const marker = and(eq(systemSettings.organizationId, organizationId), eq(systemSettings.key, "demo_seed"));
  const verified = await db.select({ id: landDocuments.id }).from(landDocuments).where(eq(landDocuments.status, "VERIFIED"));
  // Simulate a v5 database: no titles yet, marker one version behind.
  await db.delete(landDocuments);
  await db.update(plots).set({ procurementEligibility: plots.reviewEligibility });
  expect(await db.update(systemSettings).set({ version: 5 }).where(marker).returning()).toHaveLength(1);
  await seedDatabase(db, password);
  const [{ version }] = await db.select({ version: systemSettings.version }).from(systemSettings).where(marker);
  expect(version).toBe(6);
  const after = await db.select({ id: landDocuments.id }).from(landDocuments).where(eq(landDocuments.status, "VERIFIED"));
  expect(after.length).toBeGreaterThanOrEqual(verified.length - 1);
  expect(await pendingDemo()).toHaveLength(2);
  await seedDatabase(db, password);
  expect(await db.select({ id: landDocuments.id }).from(landDocuments)).toHaveLength(after.length + 2);
});
