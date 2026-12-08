import { randomBytes } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { PlotGeometry } from "@/shared/domain";
import type { SessionUser } from "@/server/auth/access";
import { findingKey } from "@/server/anomaly/detectors";
import { listAnomalies, refreshDetection, resolveAnomaly, runDetection } from "@/server/anomaly/service";
import { createDatabase } from "@/server/db/client";
import { anomalyCases, auditLogs, farmers, plots, riskAssessments, stockLedger, systemSettings, transactions } from "@/server/db/schema";
import { procurementDefaults } from "@/server/domain/policy";
import { plotDistrictLabel } from "@/server/geo/pilot";
import { enqueueJob, readJob, runJob } from "@/server/jobs/service";
import { addLedgerEntry, approveLedgerAdjustment, listBalances, pendingLedgerAdjustments } from "@/server/ledger/service";
import { createPlot, importPlots, listPlots, plotDetail, updatePlot } from "@/server/plots/service";
import { listQuotas } from "@/server/quota/service";
import { listRisk } from "@/server/risk/service";
import { traceGraph } from "@/server/trace/service";
import { importTransactions } from "@/server/transactions/import";
import { approveAdjustment, correctTransaction, createLot, createTransaction, listTransactions, previewTransaction, reviewDuplicate } from "@/server/transactions/service";
import { compareCases, latestValidation, latestValidationPair, storeValidationPair, validateProduct } from "@/server/validation/service";
import { migrateDatabase } from "../../../database/migrate";
import { seedDatabase, seedUuid } from "../../../database/seed";
import { demoSeed, independentSeed, scenarioPlan } from "../../../database/seed-scenarios";

const connection = createDatabase({ url: "", dataDir: "memory://" });
const db = connection.db;
function actor(role: SessionUser["roles"][number], account = role === "OFFICER" ? "officer1" : "monitor"): SessionUser {
  return { id: seedUuid("user:" + (role === "ADMIN" ? role : account)), name: role, organizationId: seedUuid("organization"),
    supplierId: null, roles: [role], sessionId: seedUuid("domain-test:" + role) };
}
const admin = { actor: actor("ADMIN") };
const reviewer = { actor: actor("OFFICER") };
const collectorId = seedUuid("collector:0");
const officer = { actor: actor("OFFICER", "officer2") };
const monitor = { actor: actor("MONITOR") };
const factoryId = seedUuid("factory");
const seasonId = seedUuid("season:2025-main");
const farmerId = seedUuid("farmer:0");
const occurredAt = "2025-06-07T12:34:56+07:00";
const rectangle = (x: number, y: number): PlotGeometry => ({
  type: "Polygon", coordinates: [[[x, y], [x + .0003, y], [x + .0003, y + .0003], [x, y + .0003], [x, y]]],
});
const newPlot = (code: string, x: number) => ({ code, farmerId, district: "Nan", reason: "Test domain change", geometry: rectangle(x, 17) });
const purchase = (documentNumber: string, input: Record<string, unknown> = {}) => ({
  type: "PURCHASE", supplierId: collectorId, seasonId, occurredAt, weightKg: 100, documentNumber, ...input,
});

async function eligiblePlot(code: string, x: number) {
  const { plot } = await createPlot(db, admin, newPlot(code, x));
  // A fixture stands in for the B-05 human approval workflow.
  await db.update(plots).set({ procurementEligibility: "ELIGIBLE", finalVerifiedStatus: "VERIFIED_OK" }).where(eq(plots.id, plot.id));
  return plot;
}
async function quota(plotId: string) { return (await listQuotas(db, admin.actor, { plotId, seasonId })).items[0]; }

beforeAll(async () => {
  await migrateDatabase(connection);
  await seedDatabase(db, randomBytes(18).toString("base64url"));
}, 60_000);
afterAll(async () => { await connection.close(); });

describe("B-02 domain services through PGlite", () => {
  it("seeds deterministic mobile contacts and upgrades a legacy seed in place", async () => {
    const all = await db.select().from(farmers);
    expect(all).toHaveLength(120);
    expect(all.every(({ phone }) => /^08\d-\d{3}-\d{4}$/.test(phone ?? ""))).toBe(true);
    const byId = new Map(all.map(({ id, phone }) => [id, phone]));
    for (const group of scenarioPlan(demoSeed).sharedPhones) {
      expect(new Set(group.map((index) => byId.get(seedUuid("farmer:" + index)))).size).toBe(1);
    }
    expect(new Set(byId.values()).size).toBe(96);
    await db.update(farmers).set({ phone: "SYN-PHONE-LEGACY" }).where(eq(farmers.id, farmerId));
    await db.update(systemSettings).set({ version: 3 }).where(eq(systemSettings.key, "demo_seed"));
    await seedDatabase(db, randomBytes(18).toString("base64url"));
    expect(await db.select({ phone: farmers.phone }).from(farmers).where(eq(farmers.id, farmerId)))
      .toEqual([{ phone: byId.get(farmerId) }]);
  });

  it("seeds all detectors, keeps AMBER in the review queue and scores the synthetic labels", async () => {
    const summary = await listAnomalies(db, admin.actor, {});
    expect(Object.values(summary.counts)).toHaveLength(9);
    expect(Object.values(summary.counts).every((count) => count > 0)).toBe(true);
    expect(summary.items.every(({ type }) => type !== "MODEL_REVIEW_REQUIRED")).toBe(true);
    expect((await listAnomalies(db, admin.actor, { type: "MODEL_REVIEW_REQUIRED" })).total).toBeGreaterThan(0);
    expect((await runDetection(db, admin, {})).created).toBe(0);
    expect((await runDetection(db, reviewer, {})).riskWritten).toBe(0);
    const run = await validateProduct(db, admin, "unit-test-git");
    expect(run.metrics.overall.tp).toBeGreaterThan(0);
    expect(run.metrics.overall.tp + run.metrics.overall.fn).toBe(112);
    expect(run.metrics.types).toHaveLength(9);
    expect(await latestValidation(db, admin.actor)).toMatchObject({ id: run.id, gitSha: "unit-test-git" });
    const { total, items: risks } = await listRisk(db, admin.actor, { seasonId, limit: 500 });
    expect(total).toBe(200);
    const eligible = await listPlots(db, admin.actor, { seasonId, modelStatus: "GREEN", eligibility: "ELIGIBLE" });
    const lowUse = await listQuotas(db, admin.actor, { seasonId, limit: 500 });
    const lowUseIds = new Set(lowUse.items.filter(({ utilizationPct }) => utilizationPct != null && utilizationPct < 90).map(({ plotId }) => plotId));
    const eligibleIds = new Set(eligible.items.map(({ id }) => id));
    const quiet = risks.filter(({ plotId, openCaseIds, reasons }) =>
      eligibleIds.has(plotId) && lowUseIds.has(plotId) && !openCaseIds.length && !reasons.length);
    expect(quiet.length).toBeGreaterThan(0);
    expect(quiet.every(({ level, score }) => level === "LOW" && score === 0)).toBe(true);
    const reasons = risks.flatMap(({ reasons }) => reasons);
    expect(reasons.some(({ code }) => code === "MASS_BALANCE_VIOLATION")).toBe(false);
    const linked = reasons.filter(({ code }) => code === "LINKED_LOT_ISSUE");
    expect(linked.length).toBeGreaterThan(0);
    expect(linked.every(({ points, evidence_ref }) => points === 5 && evidence_ref.startsWith("LOT:"))).toBe(true);
    const { items: lots } = await listBalances(db, admin.actor, { seasonId, level: "LOT" });
    const violatingLot = lots.find(({ varianceKg }) => varianceKg > 0)!;
    expect(violatingLot.risk).toMatchObject({ score: 35, level: "MEDIUM" });
    expect(lots.find(({ varianceKg }) => varianceKg === 0)?.risk).toMatchObject({ score: 0, level: "LOW" });
    const { items: holders } = await listBalances(db, admin.actor, { seasonId, level: "SUPPLIER" });
    const graph = await traceGraph(db, admin.actor, { kind: "LOT", id: violatingLot.id, seasonId });
    const root = graph.nodes.find(({ id }) => id === graph.root);
    expect(root?.lotRisk).toEqual(violatingLot.risk);
    expect(root?.holderRisk).toMatchObject({ score: 35, level: "MEDIUM" });
    expect(holders.find(({ name }) => name === root?.label)?.risk).toEqual(root?.holderRisk);
  });

  it("stores the benchmark runs as a scoped pair independently of an organization snapshot", async () => {
    expect(scenarioPlan(demoSeed)).toEqual(scenarioPlan(demoSeed));
    expect(scenarioPlan(demoSeed).overlapPairs).not.toEqual(scenarioPlan(independentSeed).overlapPairs);
    expect(scenarioPlan(demoSeed).flows).not.toEqual(scenarioPlan(independentSeed).flows);
    const metrics = compareCases([], []);
    const stored = await storeValidationPair(db, admin, [
      { rngSeed: demoSeed, dataset: "Demo seed", gitSha: "fixture", createdAt: new Date(), metrics },
      { rngSeed: independentSeed, dataset: "Independent seed", gitSha: "fixture", createdAt: new Date(), metrics },
    ]);
    expect(stored[0].batchId).toBe(stored[1].batchId);
    expect((await latestValidationPair(db, admin.actor)).map(({ rngSeed }) => rngSeed)).toEqual([demoSeed, independentSeed]);
    expect(await latestValidationPair(db, { ...admin.actor, organizationId: seedUuid("another organization") })).toEqual([]);
  });

  it("applies versioned rules and uses only synthetic records for experimental vehicle GPS", async () => {
    const red = (await listPlots(db, admin.actor, { modelStatus: "RED", provenance: "FORESTIX_TRAIN" })).items[0];
    expect((await listRisk(db, admin.actor, { plotId: red.id, seasonId })).items[0]).toMatchObject({
      rulesVersion: 2, level: "HIGH",
    });
    const target = (await listTransactions(db, admin.actor, { seasonId, type: "INTAKE" })).items[0];
    const base = { organizationId: admin.actor.organizationId, createdBy: admin.actor.id, effectiveAt: new Date(0), reason: "Risk and GPS test settings" };
    const value = [{ vehicleId: target.vehicleId, transactionId: target.id, longitude: 101, latitude: 19,
      district: "Nan synthetic boundary", bounds: [100, 18, 100.1, 18.1] }];
    await db.insert(systemSettings).values([
      { ...base, key: "risk_rules", provenance: "SYNTHETIC", version: 3, value: { points: { ML_RED: 99 } } },
      { ...base, key: "synthetic_vehicle_gps", provenance: "USER", version: 1, value },
    ]);
    await runDetection(db, admin, { seasonId });
    const risk = (await listRisk(db, admin.actor, { plotId: red.id, seasonId })).items[0];
    expect(risk.rulesVersion).toBe(3);
    expect(risk.reasons).toEqual(expect.arrayContaining([expect.objectContaining({ code: "ML_RED", points: 99 })]));
    await expect(db.update(riskAssessments).set({ score: 0 }).where(eq(riskAssessments.id, risk.id))).rejects.toThrow();
    const gpsQuery = { seasonId, type: "IDENTITY_GPS_ANOMALY", q: "SYNTHETIC_GPS_OUTSIDE_DISTRICT" };
    expect((await listAnomalies(db, admin.actor, gpsQuery)).total).toBe(0);
    await db.insert(systemSettings).values({ ...base, key: "synthetic_vehicle_gps", provenance: "SYNTHETIC", version: 2, value });
    await runDetection(db, admin, { seasonId });
    expect((await listAnomalies(db, admin.actor, gpsQuery)).items).toEqual([
      expect.objectContaining({ experimental: true, provenance: "SYNTHETIC", reasonCode: "SYNTHETIC_GPS_OUTSIDE_DISTRICT" }),
    ]);
  }, 45_000);

  it("scopes plots and transactions to the actor organization and blocks MONITOR writes", async () => {
    expect((await listPlots(db, monitor.actor, {})).total).toBe(200);
    await expect(plotDetail(db, monitor.actor, seedUuid("plot:PLOT-SYN-0001"))).resolves.toHaveProperty("plot");
    const visible = (await listTransactions(db, monitor.actor, { limit: 500 })).items;
    expect(visible.length).toBeGreaterThan(0);
    expect(visible.some((row) => row.supplierId !== collectorId)).toBe(true);
    const other = { ...admin.actor, organizationId: seedUuid("another organization") };
    await expect(plotDetail(db, other, visible.find((row) => row.sourcePlotId)!.sourcePlotId)).rejects.toMatchObject({ status: 404 });
    await expect(createPlot(db, { actor: actor("MONITOR") }, newPlot("FORBIDDEN", 97.1))).rejects.toMatchObject({ status: 403 });
    await expect(createTransaction(db, monitor, purchase("FORBIDDEN"))).rejects.toMatchObject({ status: 403 });
  });

  it("publishes neutral plot codes and scopes Forestix reference lookup and readback by role", async () => {
    const ref = "G2-MC-002";
    const plotId = seedUuid("plot:" + ref);
    const adminMatch = await listPlots(db, admin.actor, { q: ref });
    expect(adminMatch.items).toHaveLength(1);
    expect(adminMatch.items[0].code).toMatch(/^NAN-MC-[0-9]{4}$/);
    expect(JSON.stringify(adminMatch)).not.toContain(ref);
    expect((await listPlots(db, actor("MONITOR"), { q: ref })).total).toBe(0);
    expect((await plotDetail(db, actor("OFFICER"), plotId)).modelReference).toBe(ref);
    expect(JSON.stringify(await plotDetail(db, actor("MONITOR"), plotId))).not.toContain(ref);
  });

  it("warns about plots outside Nan from coordinates, even when the district label is in Nan", async () => {
    const geometry = rectangle(100.5, 13.65);
    const outside = await createPlot(db, officer, { farmerId, district: "Pua", geometry, reason: "Test pilot boundary" });
    expect(outside).toMatchObject({ outsideNan: true, plot: { code: expect.stringMatching(/^PLT-/) } });
    expect(plotDistrictLabel(outside.plot)).toBe("นอกพื้นที่นำร่อง");
    expect(await listPlots(db, officer.actor, { id: outside.plot.id, district: "นอกพื้นที่นำร่อง" })).toMatchObject({ total: 1 });
    const moved = await updatePlot(db, officer, outside.plot.id, {
      expectedVersion: 1, geometry: rectangle(100.91, 19.17), reason: "Correct boundary to Nan",
    });
    expect(moved).toMatchObject({ outsideNan: false, plot: { code: expect.stringMatching(/^NAN-PUA-/) } });
    expect(plotDistrictLabel({ ...moved.plot, district: "MUEANG_NAN" })).toBe("เมืองน่าน");
    expect(plotDistrictLabel(moved.plot)).toBe("ปัว");
    const preview = await importPlots(db, officer, { mode: "preview", filename: "boundary.geojson", collection: {
      type: "FeatureCollection", features: [{ type: "Feature", geometry, properties: { district: "Pua", farmerId } }],
    } });
    expect(preview).toMatchObject({ valid: 1, outsideNan: 1, preview: [{ code: expect.stringMatching(/^PLT-/), warning: expect.any(String) }] });
  });

  it("requires a second operator for encroachment confirmation and manual ledger adjustments", async () => {
    const item = (await listAnomalies(db, officer.actor, { type: "DEFORESTATION_RISK", status: "NEW" })).items[0];
    const decision = { status: "RESOLVED_CONFIRMED", reason: "Field visit confirmed evidence" };
    const pending = await resolveAnomaly(db, officer, item.id, decision);
    expect(pending).toMatchObject({ status: "NEW", confirmationProposedBy: officer.actor.id });
    await expect(resolveAnomaly(db, officer, item.id, { ...decision, confirm: true })).rejects.toMatchObject({ status: 403 });
    await expect(resolveAnomaly(db, monitor, item.id, { ...decision, confirm: true })).rejects.toMatchObject({ status: 403 });
    expect(await resolveAnomaly(db, reviewer, item.id, { ...decision, confirm: true }))
      .toMatchObject({ status: "RESOLVED_CONFIRMED", confirmedBy: reviewer.actor.id });

    const lot = await createLot(db, officer, { code: "TEST-PENDING-LEDGER", holderId: collectorId, seasonId });
    const request = await addLedgerEntry(db, officer, { movement: "ADJUSTMENT", lotId: lot.id, quantityKg: 500,
      reason: "Reconcile measured weight", occurredAt }, refreshDetection);
    const approval = { adjustmentId: request.id, reason: "Verified the scale receipt" };
    expect((await pendingLedgerAdjustments(db, monitor.actor, { lotId: lot.id })).total).toBe(1);
    await expect(approveLedgerAdjustment(db, officer, approval, refreshDetection)).rejects.toMatchObject({ status: 403 });
    await expect(approveLedgerAdjustment(db, monitor, approval, refreshDetection)).rejects.toMatchObject({ status: 403 });
    await expect(approveLedgerAdjustment(db, reviewer, approval, refreshDetection))
      .resolves.toMatchObject({ approverId: reviewer.actor.id, quantityKg: "500.000" });
    expect((await pendingLedgerAdjustments(db, monitor.actor, { lotId: lot.id })).total).toBe(0);
  });

  it("versions plots, previews and commits valid GeoJSON rows, flags overlap and audits case resolution", async () => {
    const a = await createPlot(db, officer, newPlot("TEST-PLOT-A", 97.2));
    const b = await createPlot(db, officer, newPlot("TEST-PLOT-B", 97.2001));
    expect(b.overlaps.find((hit) => hit.plotId === a.plot.id)?.geometry).toBeTruthy();
    const cases = (await listAnomalies(db, admin.actor, { plotId: a.plot.id, type: "POLYGON_OVERLAP" })).items;
    expect(cases).toHaveLength(1);
    expect(await resolveAnomaly(db, reviewer, cases[0].id, { status: "IN_INVESTIGATION", reason: "Inspect field boundary" }))
      .toMatchObject({ status: "IN_INVESTIGATION" });
    expect((await listAnomalies(db, admin.actor, { id: cases[0].id })).items[0].investigationId).toBeTruthy();
    await resolveAnomaly(db, reviewer, cases[0].id, { status: "RESOLVED_FALSE_POSITIVE", reason: "Verified field boundary" });
    const changes = await updatePlot(db, officer, a.plot.id, { expectedVersion: 1, geometry: rectangle(97.21, 17), reason: "Survey update" });
    expect(changes.version).toBe(2);
    await expect(updatePlot(db, officer, a.plot.id, { expectedVersion: 1, reason: "Stale edit", district: "Nan" })).rejects.toMatchObject({ status: 409 });
    expect((await plotDetail(db, admin.actor, a.plot.id)).history.map(({ version }) => version)).toEqual([2, 1]);
    const source = newPlot("TEST-UPLOAD", 97.22);
    const collection = { type: "FeatureCollection", features: [
      { type: "Feature", properties: { code: source.code, district: source.district, farmerId }, geometry: source.geometry },
      { type: "Feature", properties: { code: "BAD", district: "Nan", farmerId }, geometry: rectangle(1, 17) },
    ] };
    const preview = await importPlots(db, officer, { mode: "preview", filename: "plots.geojson", collection });
    expect(preview).toMatchObject({ valid: 1, invalid: 1, preview: [{ code: expect.stringMatching(/^PLT-[0-9]{4}$/) }, { row: 2 }] });
    const proposedCode = "preview" in preview ? preview.preview?.[0].code : undefined;
    expect((await listPlots(db, officer.actor, { q: proposedCode })).total).toBe(0);
    const imported = await importPlots(db, officer, { mode: "commit", filename: "plots.geojson", collection });
    expect(imported).toMatchObject({ inserted: 1, invalid: 1 });
    expect((await listPlots(db, officer.actor, { q: proposedCode })).total).toBe(1);
    expect(await db.select().from(auditLogs).where(eq(auditLogs.entityId, cases[0].id))).toEqual(expect.arrayContaining([
      expect.objectContaining({ action: "RESOLVE_ANOMALY", actorId: reviewer.actor.id }),
    ]));
  }, 45_000);

  it("marks an older ML result stale and gives NO_RESULT when an edited training boundary is analyzed offline", async () => {
    const plotId = seedUuid("plot:G2-MC-002");
    const before = await plotDetail(db, admin.actor, plotId);
    expect(before.plot.stale).toBe(false);
    await updatePlot(db, admin, plotId, { district: before.plot.district, reason: "Attribute-only update" });
    expect((await plotDetail(db, admin.actor, plotId)).plot.stale).toBe(false);
    await updatePlot(db, admin, plotId, { geometry: rectangle(97.23, 17), reason: "New surveyed boundary" });
    expect((await plotDetail(db, admin.actor, plotId)).plot.stale).toBe(true);
    expect((await listAnomalies(db, admin.actor, { plotId, type: "INSUFFICIENT_DATA" })).items[0].reasonCode).toBe("STALE_MODEL_RESULT");
    const job = await enqueueJob(db, reviewer.actor, { plotId }, "test");
    await runJob(db, job.id, job.organizationId);
    expect(await readJob(db, reviewer.actor, job.id)).toMatchObject({ state: "COMPLETED", outcome: "NO_RESULT" });
    const detail = await plotDetail(db, admin.actor, plotId);
    expect(detail.plot.stale).toBe(false);
    expect(detail.models).toHaveLength(before.models.length + 1);
    expect(detail.models[0].modelStatus).toBeNull();
    expect(detail.models[1].id).toBe(before.models[0].id);
  }, 45_000);

  it("raises insufficient data when an analysis job reaches FAILED", async () => {
    const { plot } = await createPlot(db, admin, newPlot("TEST-JOB-FAILURE", 97.24));
    expect((await listAnomalies(db, admin.actor, { plotId: plot.id, type: "INSUFFICIENT_DATA" })).total).toBe(0);
    vi.stubEnv("FORESTIX_MODE", "LIVE");
    try {
      const job = await enqueueJob(db, reviewer.actor, { plotId: plot.id }, "test");
      await runJob(db, job.id, job.organizationId);
      expect(await readJob(db, reviewer.actor, job.id)).toMatchObject({ state: "FAILED" });
      expect((await listAnomalies(db, admin.actor, { plotId: plot.id, type: "INSUFFICIENT_DATA" })).items[0]).toMatchObject({
        reasonCode: "ANALYSIS_JOB_FAILED",
      });
    } finally {
      vi.unstubAllEnvs();
    }
  }, 45_000);

  it("scores invalid geometry even when a low-confidence case previously used the same key", async () => {
    const { plot } = await createPlot(db, admin, newPlot("TEST-INVALID-GEOMETRY", 97.26));
    const legacyId = seedUuid("legacy-low-confidence");
    await db.insert(anomalyCases).values({
      id: legacyId, organizationId: admin.actor.organizationId, code: "LEGACY-LOW-CONFIDENCE",
      provenance: "SYNTHETIC", detectedAt: new Date(),
      plotId: plot.id, type: "INSUFFICIENT_DATA", reasonCode: "LOW_CONFIDENCE", severity: "MEDIUM",
      explanationTh: "Legacy rule fixture", relatedEntities: { plotIds: [plot.id] }, evidence: [],
      dedupeKey: findingKey("INSUFFICIENT_DATA", [plot.id]),
    });
    await db.update(plots).set({ geometry: { type: "Polygon", coordinates: [[]] } }).where(eq(plots.id, plot.id));
    await runDetection(db, admin, {});
    expect((await listAnomalies(db, admin.actor, { plotId: plot.id, type: "INSUFFICIENT_DATA" })).items).toEqual([
      expect.objectContaining({ reasonCode: "INVALID_GEOMETRY", status: "NEW" }),
    ]);
    expect((await listAnomalies(db, admin.actor, { id: legacyId })).items[0].status).toBe("CLOSED");
    await db.update(plots).set({ geometry: plot.geometry }).where(eq(plots.id, plot.id));
  }, 45_000);

  it("records a provisional purchase up to the theoretical cap and gives it a 10-point risk reason", async () => {
    const { plot } = await createPlot(db, admin, newPlot("TEST-PROVISIONAL", 97.25));
    const capKg = (await quota(plot.id)).capKg;
    const input = purchase("PROVISIONAL", { sourcePlotId: plot.id, weightKg: capKg / 2 });
    expect(await previewTransaction(db, admin.actor, input)).toMatchObject({ blocked: false, warnings: [
      { code: "SALES_ON_PENDING_PLOT", message: "ยังไม่ยืนยันสิทธิ์" },
    ] });
    await createTransaction(db, admin, input);
    expect(await quota(plot.id)).toMatchObject({
      approvedKg: 0, overQuota: false, provisionalSales: true, ineligibleSales: false,
    });
    expect((await listAnomalies(db, admin.actor, { plotId: plot.id })).total).toBe(0);
    expect((await listRisk(db, admin.actor, { plotId: plot.id, seasonId })).items[0].reasons).toContainEqual(
      expect.objectContaining({ code: "SALES_ON_PENDING_PLOT", points: 10 }),
    );
    await db.update(plots).set({ procurementEligibility: "SUSPENDED" }).where(eq(plots.id, plot.id));
    await runDetection(db, admin, { seasonId });
    expect((await listAnomalies(db, admin.actor, { plotId: plot.id, type: "SALES_ON_INELIGIBLE_PLOT" })).total).toBe(1);
    expect((await listAnomalies(db, admin.actor, { plotId: plot.id, type: "YIELD_MISMATCH" })).total).toBe(0);
  }, 45_000);

  it("atomically accepts only one of two purchases competing for the final blocked quota", async () => {
    const plot = await eligiblePlot("TEST-CONCURRENT", 97.3);
    const cap = (await quota(plot.id)).approvedKg;
    expect(cap).toBeGreaterThan(0);
    await db.insert(systemSettings).values({
      organizationId: admin.actor.organizationId, createdBy: admin.actor.id, provenance: "SYNTHETIC", key: "procurement",
      version: 2, value: { ...procurementDefaults, block_over_quota: true }, effectiveAt: new Date(0), reason: "Concurrency fixture",
    });
    try {
      const attempts = await Promise.allSettled([
        createTransaction(db, admin, purchase("QUOTA-A", { externalRef: "QUOTA-A", sourcePlotId: plot.id, weightKg: cap })),
        createTransaction(db, admin, purchase("QUOTA-B", { externalRef: "QUOTA-B", sourcePlotId: plot.id, weightKg: cap })),
      ]);
      expect(attempts.filter((outcome) => outcome.status === "fulfilled")).toHaveLength(1);
      expect(attempts.find((outcome) => outcome.status === "rejected")).toMatchObject({ reason: { status: 422 } });
      expect((await quota(plot.id))).toMatchObject({ consumedKg: cap, remainingKg: 0, utilizationPct: 100, policyVersion: 2 });
      const persisted = await db.select().from(transactions).where(eq(transactions.sourcePlotId, plot.id));
      expect(persisted).toHaveLength(1);
      expect(await db.select().from(stockLedger).where(eq(stockLedger.transactionId, persisted[0].id))).toHaveLength(1);
    } finally {
      await db.insert(systemSettings).values({
        organizationId: admin.actor.organizationId, createdBy: admin.actor.id, provenance: "SYNTHETIC", key: "procurement",
        version: 3, value: procurementDefaults, effectiveAt: new Date(0), reason: "Restore fixture policy",
      });
    }
  }, 45_000);

  it("previews over-quota warnings, requires acknowledgement, posts corrections and preserves original weight", async () => {
    const plot = await eligiblePlot("TEST-WARN", 97.4);
    const cap = (await quota(plot.id)).approvedKg;
    const payload = purchase("WARN-001", { sourcePlotId: plot.id, weightKg: cap + 20 });
    expect(await previewTransaction(db, admin.actor, payload)).toMatchObject({ blocked: false,
      warnings: [expect.objectContaining({ code: "OVER_QUOTA", kg: 20 })] });
    await expect(createTransaction(db, admin, payload)).rejects.toMatchObject({ status: 422 });
    const { transaction } = await createTransaction(db, admin, { ...payload, acknowledgeWarnings: true });
    expect((await quota(plot.id)).utilizationPct).toBeGreaterThan(100);
    expect((await listAnomalies(db, admin.actor, { plotId: plot.id, type: "YIELD_MISMATCH" })).total).toBe(1);
    await correctTransaction(db, officer, transaction.id, { kind: "RETURN", weightKg: 30, reason: "Returned weight from sale" });
    const pending = await correctTransaction(db, officer, transaction.id, { kind: "ADJUSTMENT", weightKg: 5, reason: "Corrected measured weight" });
    expect(pending.status).toBe("PENDING_APPROVAL");
    expect((await quota(plot.id)).consumedKg).toBeCloseTo(cap - 10, 3);
    await expect(approveAdjustment(db, officer, pending.id, { reason: "Insufficient role" })).rejects.toMatchObject({ status: 403 });
    await approveAdjustment(db, admin, pending.id, { reason: "Verified scale reading" });
    expect((await quota(plot.id)).consumedKg).toBeCloseTo(cap - 5, 3);
    await correctTransaction(db, officer, transaction.id, { kind: "CANCELLATION", reason: "Cancel remaining balance" });
    await expect(correctTransaction(db, officer, transaction.id, { kind: "CANCELLATION", reason: "Repeated removal" })).rejects.toMatchObject({ status: 409 });
    expect(await quota(plot.id)).toMatchObject({ consumedKg: 0, salesKg: cap + 25, returnsKg: cap + 25 });
    const detail = (await listTransactions(db, admin.actor, { id: transaction.id })).items[0];
    expect(detail).toMatchObject({ weightKg: (cap + 20).toFixed(3), status: "ACTIVE", effectiveStatus: "CANCELLED" });
    expect(detail.history).toHaveLength(3);
    expect((await listBalances(db, admin.actor, { level: "LOT", id: transaction.lotId, timeline: "true" })).items[0])
      .toMatchObject({ availableKg: 0, adjustmentsKg: 5 });
  }, 45_000);

  it("previews/commits CSV, quarantines hash duplicates, and makes external refs replay-safe", async () => {
    const plot = await eligiblePlot("TEST-CSV", 97.5);
    const { transaction: direct } = await createTransaction(db, admin, purchase("BEFORE-CSV", { acknowledgeWarnings: true }));
    expect(direct.code).toMatch(/^TXN-\d{4,}$/);
    const headers = "type,seasonId,supplierId,occurredAt,weightKg,externalRef,documentNumber,sourcePlotId";
    const row = (ref: string) => ["PURCHASE", seasonId, collectorId, occurredAt, 100, ref, "CSV SAME DOC", plot.id].join(",");
    const csv = [headers, row("CSV-1"), row("CSV-2"), "PURCHASE,invalid"].join("\n");
    const input = { csv, filename: "b02.csv" };
    expect(await importTransactions(db, admin, { ...input, mode: "preview" })).toMatchObject({ valid: 2, invalid: 1 });
    const committed = await importTransactions(db, admin, { ...input, mode: "commit" });
    expect(committed).toMatchObject({ inserted: 2, invalid: 1 });
    const sequence = Number(direct.code.slice(4));
    expect(committed.preview.slice(0, 2).map(({ code }) => code))
      .toEqual([sequence + 1, sequence + 2].map((value) => "TXN-" + String(value).padStart(4, "0")));
    const replay = await importTransactions(db, admin, { ...input, mode: "commit" });
    expect(replay).toMatchObject({ inserted: 0, skipped: 2, invalid: 1 });
    expect(replay.preview.slice(0, 2).map(({ code }) => code)).toEqual(committed.preview.slice(0, 2).map(({ code }) => code));
    const duplicate = (await listTransactions(db, admin.actor, { status: "SUSPECTED_DUPLICATE", plotId: plot.id })).items[0];
    expect(duplicate.externalRef).toBe("CSV-2");
    expect((await listAnomalies(db, reviewer.actor, { plotId: plot.id, type: "DUPLICATE_TRANSACTION" })).total).toBe(1);
    expect((await quota(plot.id)).consumedKg).toBe(100);
    await reviewDuplicate(db, reviewer, duplicate.id, { decision: "DISTINCT", reason: "Two verified receipts" });
    expect((await quota(plot.id)).consumedKg).toBe(200);
    expect((await listTransactions(db, admin.actor, { id: duplicate.id })).items[0]).toMatchObject({ effectiveStatus: "ACTIVE" });
  }, 45_000);

  it("attributes merged and split lots proportionally, masks other networks and creates missing-origin cases", async () => {
    const a = await eligiblePlot("TEST-TRACE-A", 97.6);
    const b = await eligiblePlot("TEST-TRACE-B", 97.7);
    const aggregatorId = seedUuid("network:0");
    const vehicleId = seedUuid("vehicle:0");
    const source = await createLot(db, admin, { code: "TRACE-SOURCE", holderId: collectorId, seasonId });
    const middle = await createLot(db, admin, { code: "TRACE-MIDDLE", holderId: aggregatorId, seasonId });
    await createTransaction(db, officer, purchase("TRACE-1", { weightKg: 100, lotId: source.id, sourcePlotId: a.id }));
    await createTransaction(db, officer, purchase("TRACE-2", { weightKg: 300, lotId: source.id, sourcePlotId: b.id }));
    await addLedgerEntry(db, officer, { lotId: source.id, movement: "LOSS", quantityKg: 40,
      occurredAt: "2025-06-08T12:00:00+07:00", reason: "Measured moisture shrink" }, async () => {});
    await createTransaction(db, officer, { type: "TRANSFER", seasonId, supplierId: collectorId, lotId: source.id,
      counterpartyId: aggregatorId, targetLotId: middle.id, occurredAt: "2025-06-09T12:00:00+07:00", weightKg: 200, documentNumber: "TRACE-MERGE" });
    const factory = { actor: actor("OFFICER") };
    const receipt = { type: "INTAKE", seasonId, supplierId: factoryId, counterpartyId: aggregatorId, vehicleId,
      occurredAt: "2025-06-10T12:00:00+07:00", weightKg: 80, sourceLotId: middle.id };
    const first = await createTransaction(db, factory, { ...receipt, documentNumber: "TRACE-INTAKE-1" });
    const next = await createTransaction(db, factory, { ...receipt, documentNumber: "TRACE-INTAKE-2" });
    for (const item of [first, next]) {
      const graph = await traceGraph(db, admin.actor, { kind: "TRANSACTION", id: item.transaction.id, seasonId });
      expect(graph.mode).toBe("MASS_BALANCE");
      expect(graph.attribution).toEqual([{ plotId: b.id, kg: 60, sharePct: 75 }, { plotId: a.id, kg: 20, sharePct: 25 }]);
      expect(graph.nodes.some((node) => node.kind === "VEHICLE")).toBe(true);
    }
    const forward = await traceGraph(db, admin.actor, { kind: "PLOT", id: a.id, seasonId });
    expect(forward.nodes.some((node) => node.entityId === next.transaction.lotId)).toBe(true);
    const monitorTrace = await traceGraph(db, monitor.actor, { kind: "PLOT", id: a.id, seasonId });
    expect(monitorTrace.nodes).toEqual(forward.nodes);
    const broken = await createTransaction(db, factory, { ...receipt, sourceLotId: undefined,
      documentNumber: "TRACE-NO-SOURCE", acknowledgeWarnings: true });
    const graph = await traceGraph(db, admin.actor, { kind: "TRANSACTION", id: broken.transaction.id });
    expect(graph.edges.some((edge) => edge.broken)).toBe(true);
    expect(graph.attribution).toEqual([{ plotId: null, kg: 80, sharePct: 100 }]);
    const problems = await db.select().from(anomalyCases).where(and(eq(anomalyCases.type, "MISSING_TRACEABILITY"),
      eq(anomalyCases.organizationId, admin.actor.organizationId)));
    expect(problems.some((row) => row.dedupeKey.includes(broken.transaction.id))).toBe(true);
  }, 60_000);
});
