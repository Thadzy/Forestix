import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { migrateDatabase } from "../../../database/migrate";
import type { Role } from "@/shared/domain";
import { uploadLimit } from "@/shared/operations";
import { createDatabase } from "@/server/db/client";
import { anomalyCases, auditLogs, cropSeasons, farmers, landDocuments, mlAnalysisResults, organizations, plots, riskAssessments, roles, suppliers, systemSettings, userRoles, users, yieldQuotas } from "@/server/db/schema";
import { runDetection, listAnomalies } from "@/server/anomaly/service";
import type { Mutation } from "@/server/domain/context";
import { createPolicy, policyHistory, procurement } from "@/server/domain/policy";
import { cacheKey, storeMonth } from "@/server/imagery/cache";
import { plotGrid } from "@/server/imagery/grid";
import { compareImagery, imageryQuery } from "@/server/imagery/service";
import { requestPlotReview } from "@/server/plots/review";
import { listQuotas } from "@/server/quota/service";
import { alertFeed } from "@/server/review/alerts";
import { feedbackLabel } from "@/server/review/feedback";
import { visitPhoto } from "@/server/review/photo";
import { modelFeedback, readPhoto } from "@/server/review/read";
import { assignCase, decideCase, recordVisit } from "@/server/review/service";
import { createTransaction, previewTransaction } from "@/server/transactions/service";

const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAADElEQVQImWNgaGAAAAEEAIEl6+oTAAAAAElFTkSuQmCC", "base64");
const connection = createDatabase({ url: "", dataDir: "memory://" });
const { db } = connection;
const owned = { organizationId: randomUUID(), provenance: "SYNTHETIC" } as const;
const session = (name: string, role: Role): Mutation => ({
  actor: { organizationId: owned.organizationId, id: randomUUID(), name, roles: [role], supplierId: null, sessionId: randomUUID() },
  provenance: "SYNTHETIC",
});
const one = session("Officer one", "OFFICER");
const two = session("Officer two", "OFFICER");
const admin = session("Admin", "ADMIN");
const monitor = session("Monitor", "MONITOR");
const otherOrg = { ...one.actor, organizationId: randomUUID() };
const farmerId = randomUUID();
const supplierId = randomUUID();
const plotId = randomUUID();
const seasonId = randomUUID();
const caseId = randomUUID();
const modelId = randomUUID();
const purchase = { type: "PURCHASE", seasonId, supplierId, sourcePlotId: plotId,
  occurredAt: "2025-06-01T00:00:00Z", weightKg: 100, documentNumber: "FP-PURCHASE" };

beforeAll(async () => {
  await migrateDatabase(connection);
  await db.insert(organizations).values({ id: owned.organizationId, slug: "review-test", name: "Review tests", provenance: "SYNTHETIC" });
  await db.insert(roles).values((["ADMIN", "OFFICER", "MONITOR"] as const).map((code) => ({ code, provenance: "SYNTHETIC" as const })));
  await db.insert(users).values([one, two, admin, monitor].map(({ actor }) => ({
    ...owned, id: actor.id, name: actor.name, email: actor.id + "@example.test", passwordHash: "fixture",
  })));
  await db.insert(userRoles).values([one, two, admin, monitor].map(({ actor }) => ({
    ...owned, userId: actor.id, role: actor.roles[0],
  })));
  await db.insert(suppliers).values({ ...owned, id: supplierId, code: "S-TEST", name: "Fixture", type: "COLLECTOR" });
  await db.insert(farmers).values({ ...owned, id: farmerId, supplierId, code: "F-TEST", name: "Fixture" });
  await db.insert(plots).values({ ...owned, id: plotId, farmerId, code: "PLT-0001", district: "mueang nan",
    forestixRef: "FX-test", areaRai: "10", minLng: "100", maxLng: "100.1", minLat: "18", maxLat: "18.1",
    geometry: { type: "Polygon", coordinates: [[[100, 18], [100.1, 18], [100.1, 18.1], [100, 18.1], [100, 18]]] },
    procurementEligibility: "ELIGIBLE", reviewEligibility: "ELIGIBLE", finalVerifiedStatus: "VERIFIED_OK",
  });
  const title = Buffer.from("%PDF-1.4\n%%EOF\n");
  await db.insert(landDocuments).values({ ...owned, plotId, docType: "CHANOTE", docNumber: "T-1", bytes: title,
    byteSize: title.length, contentType: "application/pdf", filename: "title.pdf", status: "VERIFIED",
    createdBy: one.actor.id, reviewedBy: one.actor.id, reviewedAt: new Date() });
  await db.insert(mlAnalysisResults).values({
    ...owned, id: modelId, plotId, adapterMode: "MOCK", modelStatus: "GREEN", modelVersion: "fixture",
  });
  await db.insert(cropSeasons).values({ ...owned, id: seasonId, code: "test", name: "Fixture",
    startsOn: "2025-01-01", endsOn: "2025-12-31" });
  await db.insert(anomalyCases).values({ ...owned, id: caseId, code: "CASE-TEST", dedupeKey: "TEST", plotId, seasonId,
    type: "MODEL_REVIEW_REQUIRED", severity: "MEDIUM", reasonCode: "TEST", explanationTh: "ข้อมูลทดสอบ",
    detectedAt: new Date(), relatedEntities: { plotIds: [plotId] }, evidence: [{ kind: "MODEL_RESULT", id: modelId }],
  });
});

afterAll(() => connection.close());

it("keeps eligibility until a different officer confirms, stores the visit and exports against the original model", async () => {
  await expect(assignCase(db, one, caseId, { action: "assign", assigneeId: monitor.actor.id })).rejects.toMatchObject({ status: 422 });
  await assignCase(db, one, caseId, { action: "claim" });
  await expect(assignCase(db, two, caseId, { action: "claim" })).rejects.toMatchObject({ status: 409 });
  await expect(decideCase(db, one, caseId, { action: "close", outcome: "ENCROACHMENT" })).rejects.toMatchObject({ status: 422 });

  const form = new FormData();
  form.set("visitedOn", "2025-12-08");
  form.set("notes", "บันทึกทดสอบ");
  form.set("outcome", "ENCROACHMENT");
  form.set("photo", new File([png], "visit.png", { type: "image/png" }));
  const visit = await recordVisit(db, one, caseId, form) as { id: string };
  expect(await readPhoto(db, monitor.actor, visit.id)).toEqual({
    bytes: (await visitPhoto(new File([png], "visit.png", { type: "image/png" })))?.bytes, contentType: "image/png",
  });
  await expect(readPhoto(db, otherOrg, visit.id)).rejects.toMatchObject({ status: 404 });

  await db.insert(mlAnalysisResults).values({
    ...owned, plotId, adapterMode: "MOCK", modelStatus: "RED", modelVersion: "later-model",
    analyzedAt: new Date(Date.now() + 1000),
  });
  await expect.soft(previewTransaction(db, one.actor, purchase)).resolves.toMatchObject({
    warnings: [expect.objectContaining({ code: "PLOT_NOT_ELIGIBLE" })],
  });
  await expect(decideCase(db, one, caseId, { action: "close", outcome: "ENCROACHMENT" }))
    .resolves.toMatchObject({ awaitingConfirmation: true });
  await expect(decideCase(db, one, caseId, { action: "confirm" })).rejects.toMatchObject({ status: 403 });
  expect((await db.select().from(plots).where(eq(plots.id, plotId)))[0].procurementEligibility).toBe("ELIGIBLE");
  await expect(modelFeedback(db, one.actor)).resolves.toEqual([]);

  await expect.soft(decideCase(db, two, caseId, { action: "confirm" })).resolves.toMatchObject({ awaitingConfirmation: false, label: "FN" });
  expect((await db.select().from(plots).where(eq(plots.id, plotId)))[0].procurementEligibility).toBe("NOT_ELIGIBLE");
  expect(Number((await db.select().from(yieldQuotas).where(eq(yieldQuotas.plotId, plotId)))[0].approvedQuotaKg)).toBe(0);
  expect((await db.select().from(mlAnalysisResults).where(eq(mlAnalysisResults.id, modelId)))[0].modelStatus).toBe("GREEN");
  await expect.soft(modelFeedback(db, one.actor)).resolves.toMatchObject([{
    plotCode: "PLT-0001", forestixRef: "FX-test", modelStatus: "GREEN", outcome: "ENCROACHMENT", label: "FN",
  }]);
  const audit = await db.select().from(auditLogs).where(eq(auditLogs.entityId, caseId));
  expect(audit.map(({ action }) => action)).toEqual(expect.arrayContaining([
    "CLAIM_REVIEW_CASE", "RECORD_FIELD_VISIT", "RECORD_REVIEW_DECISION", "CONFIRM_REVIEW_DECISION", "CLOSE_REVIEW_CASE",
  ]));
  expect(audit.find(({ action }) => action === "CONFIRM_REVIEW_DECISION")?.actorId).toBe(two.actor.id);
  await expect(db.delete(auditLogs).where(eq(auditLogs.entityId, caseId))).rejects.toThrow();
});

it("closes with a written reason when there is no field visit and keeps eligibility on an inconclusive decision", async () => {
  const [row] = await db.insert(anomalyCases).values({ ...owned, code: "CASE-REASON", dedupeKey: "REASON", plotId, seasonId,
    type: "MODEL_REVIEW_REQUIRED", severity: "MEDIUM", reasonCode: "TEST", explanationTh: "ข้อมูลทดสอบ",
    detectedAt: new Date(), relatedEntities: { plotIds: [plotId] }, evidence: [],
  }).returning();
  await expect(decideCase(db, one, row.id, { action: "close", outcome: "INSUFFICIENT", reason: "ข้อมูลภาพไม่ครบ" }))
    .resolves.toMatchObject({ awaitingConfirmation: false, label: null });
  expect((await db.select().from(plots).where(eq(plots.id, plotId)))[0].procurementEligibility).toBe("NOT_ELIGIBLE");
});

it("keeps the plot investigation open until its last open case closes", async () => {
  const [plot] = await db.insert(plots).values({ ...owned, farmerId, code: "PLT-MULTI-CASE", district: "mueang nan",
    areaRai: "10", minLng: "101", maxLng: "101.1", minLat: "18", maxLat: "18.1",
    geometry: { type: "Polygon", coordinates: [[[101, 18], [101.1, 18], [101.1, 18.1], [101, 18.1], [101, 18]]] },
    investigationStatus: "IN_REVIEW",
  }).returning();
  const relatedCase = { ...owned, plotId: plot.id, seasonId, type: "MODEL_REVIEW_REQUIRED", severity: "MEDIUM",
    reasonCode: "TEST", explanationTh: "ข้อมูลทดสอบ", detectedAt: new Date(), relatedEntities: { plotIds: [plot.id] }, evidence: [],
  } as const;
  const [first, second] = await db.insert(anomalyCases).values([
    { ...relatedCase, code: "CASE-MULTI-1", dedupeKey: "MULTI-1", status: "NEW" },
    { ...relatedCase, code: "CASE-MULTI-2", dedupeKey: "MULTI-2", status: "IN_INVESTIGATION" },
  ]).returning();
  const decision = { action: "close", outcome: "INSUFFICIENT", reason: "ข้อมูลภาพไม่ครบ" };
  const plotStatus = () => db.select({ investigationStatus: plots.investigationStatus }).from(plots).where(eq(plots.id, plot.id));

  await expect(decideCase(db, one, first.id, decision)).resolves.toMatchObject({ awaitingConfirmation: false });
  await expect(plotStatus()).resolves.toEqual([{ investigationStatus: "IN_REVIEW" }]);

  await expect(decideCase(db, one, second.id, decision)).resolves.toMatchObject({ awaitingConfirmation: false });
  await expect(plotStatus()).resolves.toEqual([{ investigationStatus: "CLOSED" }]);
});

it("requires confirmation to restore eligibility and exports a confirmed false positive", async () => {
  const [row] = await db.insert(anomalyCases).values({ ...owned, code: "CASE-FP", dedupeKey: "FP", plotId, seasonId,
    type: "MODEL_REVIEW_REQUIRED", severity: "MEDIUM", reasonCode: "TEST", explanationTh: "ข้อมูลทดสอบ",
    detectedAt: new Date(), relatedEntities: { plotIds: [plotId] }, evidence: [],
  }).returning();
  await expect(decideCase(db, two, row.id, { action: "close", outcome: "NO_ENCROACHMENT", reason: "ตรวจสอบหลักฐานเพิ่มเติม" }))
    .resolves.toMatchObject({ awaitingConfirmation: true });
  await expect(decideCase(db, two, row.id, { action: "confirm" })).rejects.toMatchObject({ status: 403 });
  await expect(decideCase(db, one, row.id, { action: "confirm" })).resolves.toMatchObject({ label: "FP" });
  expect((await db.select().from(plots).where(eq(plots.id, plotId)))[0].procurementEligibility).toBe("ELIGIBLE");
  const feedback = await modelFeedback(db, two.actor);
  expect(feedback.find(({ caseId }) => caseId === row.code)).toMatchObject({ modelStatus: "RED", label: "FP" });
});

it("uses the confirmed RED false positive for purchases, quota and detection", async () => {
  await expect.soft(previewTransaction(db, one.actor, purchase)).resolves.toMatchObject({ blocked: false, warnings: [] });
  await createTransaction(db, one, { ...purchase, acknowledgeWarnings: true });
  const quota = (await listQuotas(db, one.actor, { seasonId, plotId })).items[0];
  expect.soft(quota).toMatchObject({ eligibility: "ELIGIBLE", consumedKg: 100, ineligibleSales: false });
  const findings = await listAnomalies(db, one.actor, { type: "SALES_ON_INELIGIBLE_PLOT", plotId, seasonId });
  expect(findings.items).toEqual([]);
});

it("reopens a plot investigation when a new case is requested or detected", async () => {
  const [plot] = await db.insert(plots).values({
    ...owned, farmerId, code: "PLT-REOPEN", district: "mueang nan", areaRai: "10",
    minLng: "102", maxLng: "102.1", minLat: "18", maxLat: "18.1",
    geometry: { type: "Polygon", coordinates: [[[102, 18], [102.1, 18], [102.1, 18.1], [102, 18.1], [102, 18]]] },
  }).returning();
  const request = () => requestPlotReview(db, one, { plotIds: [plot.id], seasonId, reason: "Fixture review" });
  const close = (id: string) => decideCase(db, one, id, { action: "close", outcome: "INSUFFICIENT", reason: "Fixture decision" });
  const status = () => db.select({ status: plots.investigationStatus }).from(plots).where(eq(plots.id, plot.id));
  const first = await request();
  await close(first.caseIds[0]);
  await expect(status()).resolves.toEqual([{ status: "CLOSED" }]);

  const second = await request();
  expect(second.created).toBe(1);
  await expect.soft(status()).resolves.toEqual([{ status: "OPEN" }]);
  await close(second.caseIds[0]);
  await expect(status()).resolves.toEqual([{ status: "CLOSED" }]);

  await db.insert(mlAnalysisResults).values({
    ...owned, plotId: plot.id, adapterMode: "MOCK", modelStatus: "RED", modelVersion: "detector-fixture",
  });
  await runDetection(db, one, {});
  const detected = await listAnomalies(db, one.actor, { plotId: plot.id, type: "DEFORESTATION_RISK", status: "NEW" });
  expect(detected.total).toBe(1);
  await expect(status()).resolves.toEqual([{ status: "OPEN" }]);
});

it("creates audited immutable policy versions and selects them by effective time", async () => {
  const baseline = await procurement(db, admin.actor);
  const future = await createPolicy(db, admin, { yieldCap: 1200, ndviThreshold: 0.35, effectiveAt: "2099-01-01T00:00:00Z", reason: "future policy" });
  expect(await procurement(db, admin.actor)).toEqual(baseline);
  const now = await createPolicy(db, admin, { yieldCap: 1000, ndviThreshold: 0.25, effectiveAt: "2026-01-01T00:00:00Z", reason: "active policy" });
  expect(now.version).toBe(future.version + 1);
  expect(await procurement(db, admin.actor)).toMatchObject({ version: now.version, yield_cap_kg_per_rai: 1000, ndvi_drop_threshold: 0.25 });
  expect(await policyHistory(db, admin.actor)).toMatchObject([
    { version: now.version, yield_cap_kg_per_rai: 1000 }, { version: future.version, yield_cap_kg_per_rai: 1200 },
    { version: baseline.version, yield_cap_kg_per_rai: 900, ndvi_drop_threshold: 0.2 },
  ]);
  await expect(db.update(systemSettings).set({ reason: "overwrite" }).where(eq(systemSettings.id, future.id))).rejects.toThrow();
  await expect(db.delete(systemSettings).where(eq(systemSettings.id, future.id))).rejects.toThrow();
  expect((await db.select().from(auditLogs).where(eq(auditLogs.entityId, now.id)))[0].action).toBe("CREATE_PROCUREMENT_POLICY");
  const quota = (await listQuotas(db, one.actor, { seasonId, plotId })).items[0];
  expect(quota).toMatchObject({ capKg: 10000, approvedKg: 10000, policyVersion: now.version });

  const [plot] = await db.select().from(plots).where(eq(plots.id, plotId));
  const grid = plotGrid(plot.geometry);
  const checkedAt = new Date();
  const cachedBase = { plotId, geometryKey: cacheKey(plot.geometry), checkedAt, expiresAt: new Date(+checkedAt + 60_000),
    cloud: 0, png };
  for (const [month, value] of [["2025-05", 0.5], ["2025-06", 0.27]] as const) {
    const ndvi = Buffer.alloc(grid.width * grid.height * 4);
    for (let offset = 0; offset < ndvi.length; offset += 4) ndvi.writeFloatLE(value, offset);
    await storeMonth(db, { ...cachedBase, month, ndvi, sceneId: month, capturedAt: month + "-01" });
  }
  const result = await compareImagery(db, plot, one.actor, imageryQuery.parse({ before: "2025-05", after: "2025-06", threshold: 0.1 }));
  expect(result).toMatchObject({ threshold: 0.25, change: { changed: 0 } });
});

it("keeps plot eligibility unchanged when officers close a duplicate transaction case", async () => {
  const [row] = await db.insert(anomalyCases).values({
    ...owned, code: "CASE-DUP", dedupeKey: "DUP", plotId, seasonId, type: "DUPLICATE_TRANSACTION",
    severity: "MEDIUM", reasonCode: "TEST", explanationTh: "Duplicate transaction", detectedAt: new Date(),
    relatedEntities: { plotIds: [plotId] }, evidence: [],
  }).returning();
  await decideCase(db, one, row.id, { action: "close", outcome: "ENCROACHMENT", reason: "Fixture decision" });
  await expect(decideCase(db, two, row.id, { action: "confirm" })).resolves.toMatchObject({ awaitingConfirmation: false });
  const [plot] = await db.select().from(plots).where(eq(plots.id, plotId));
  expect(plot).toMatchObject({ procurementEligibility: "ELIGIBLE", finalVerifiedStatus: "VERIFIED_OK" });
});

it("limits first-visit alerts to recent cases and uses the full last-read window when provided", async () => {
  const alertOrg = { ...owned, organizationId: randomUUID() };
  const actor = { ...monitor.actor, organizationId: alertOrg.organizationId };
  await db.insert(organizations).values({ id: alertOrg.organizationId, slug: "alert-test", name: "Alert tests", provenance: "SYNTHETIC" });
  const [farmer] = await db.insert(farmers).values({ ...alertOrg, code: "F-ALERT", name: "Fixture" }).returning();
  const [samplePlot] = await db.select().from(plots).where(eq(plots.id, plotId));
  const [alertPlot] = await db.insert(plots).values({ ...samplePlot, ...alertOrg, id: randomUUID(), farmerId: farmer.id,
    code: "PLT-ALERT", forestixRef: null }).returning();
  const [alertSeason] = await db.insert(cropSeasons).values({ ...alertOrg, code: "alert-test", name: "Alert fixture",
    startsOn: "2026-01-01", endsOn: "2026-12-31" }).returning();
  const day = 24 * 60 * 60 * 1000;
  const now = Date.now();
  const since = new Date(now - 10 * day);
  const entry = { ...alertOrg, plotId: alertPlot.id, seasonId: alertSeason.id, type: "MODEL_REVIEW_REQUIRED" as const, severity: "MEDIUM" as const,
    explanationTh: "ข้อมูลทดสอบ", relatedEntities: { plotIds: [alertPlot.id] }, evidence: [] };
  const [redCase, sentinel, olderSentinel] = await db.insert(anomalyCases).values([
    { ...entry, code: "CASE-RED-ALERT", dedupeKey: "RED-ALERT", reasonCode: "TEST", detectedAt: new Date(now - 11 * day) },
    { ...entry, code: "CASE-S2-ALERT", dedupeKey: "S2-ALERT", reasonCode: "SENTINEL_2_CHANGE", detectedAt: new Date(now - 6 * day) },
    { ...entry, code: "CASE-S2-OLD", dedupeKey: "S2-OLD", reasonCode: "SENTINEL_2_CHANGE", detectedAt: new Date(now - 8 * day) },
  ]).returning();
  const base = { ...alertOrg, plotId: alertPlot.id, seasonId: alertSeason.id, rulesVersion: 1, reasons: [] };
  await db.insert(riskAssessments).values([
    { ...base, level: "LOW", score: 0, analyzedAt: new Date(+since + 2) },
    { ...base, level: "HIGH", score: 70, analyzedAt: new Date() },
  ]);
  await expect(alertFeed(db, actor)).resolves.toMatchObject({
    count: 1, items: [expect.objectContaining({ id: sentinel.id, kind: "SENTINEL" })],
  });
  const feed = await alertFeed(db, actor, since);
  expect(feed.count).toBe(3);
  expect(feed.items).toEqual(expect.arrayContaining([
    expect.objectContaining({ id: redCase.id, kind: "RED" }),
    expect.objectContaining({ id: sentinel.id, kind: "SENTINEL" }),
    expect.objectContaining({ id: olderSentinel.id, kind: "SENTINEL" }),
  ]));
  await expect(alertFeed(db, actor, new Date(feed.asOf))).resolves.toMatchObject({ count: 0, items: [] });
});

describe("model labelling", () => {
  it.each([
    ["RED", "ENCROACHMENT", "TP"], ["AMBER", "NO_ENCROACHMENT", "FP"], ["RED", "NO_ENCROACHMENT", "FP"],
    ["GREEN", "ENCROACHMENT", "FN"], ["GREEN", "NO_ENCROACHMENT", "TN"],
    ["RED", "INSUFFICIENT", null], [null, "ENCROACHMENT", null],
  ] as const)("%s against %s gives %s", (model, outcome, label) => {
    expect(feedbackLabel(model, outcome)).toBe(label);
  });
});

it("checks actual image signatures and the exact photo limit", async () => {
  await expect(visitPhoto(new File([png], "ok.png", { type: "image/png" }))).resolves.toMatchObject({ contentType: "image/png" });
  await expect(visitPhoto(new File([png], "spoof.jpg", { type: "image/jpeg" }))).rejects.toMatchObject({ status: 415 });
  await expect(visitPhoto(new File([png], "bad.svg", { type: "image/svg+xml" }))).rejects.toMatchObject({ status: 415 });
  const padded = new Uint8Array(uploadLimit);
  padded.set(png);
  await expect(visitPhoto(new File([padded], "limit.png", { type: "image/png" }))).resolves.toMatchObject({ contentType: "image/png" });
  await expect(visitPhoto(new File([padded, new Uint8Array(1)], "large.png", { type: "image/png" }))).rejects.toMatchObject({ status: 413 });
});
