import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { GET as auditCsv } from "../app/api/reports/audit/route";
import { POST as reviewPost } from "../app/api/review/[id]/route";
import { migrateDatabase } from "../../../database/migrate";
import type { Role } from "@/shared/domain";
import { resolveAnomaly } from "@/server/anomaly/service";
import { requestUser } from "@/server/auth/request";
import { createDatabase, database } from "@/server/db/client";
import { anomalyCases, auditLogs, caseDecisions, cropSeasons, farmers, importJobs, organizations, plots, users } from "@/server/db/schema";
import type { Mutation } from "@/server/domain/context";
import { importForestix } from "@/server/forestix/import";
import { auditTrail, seasonSummary } from "@/server/reports/service";
import { readCase, reviewQueue } from "@/server/review/read";
import { decideCase, recordVisit } from "@/server/review/service";

vi.mock("@/server/auth/request", () => ({ requestUser: vi.fn() }));
vi.mock("@/server/db/client", async (original) => ({
  ...await original<typeof import("@/server/db/client")>(), database: vi.fn(),
}));

const connection = createDatabase({ url: "", dataDir: "memory://" });
const { db } = connection;
const owned = { organizationId: randomUUID(), provenance: "SYNTHETIC" } as const;
function session(name: string, role: Role): Mutation {
  return { ...owned, actor: { id: randomUUID(), name, roles: [role], organizationId: owned.organizationId,
    supplierId: null, sessionId: randomUUID() } };
}
const proposer = session("Proposer", "OFFICER");
const officer = session("Second officer", "OFFICER");
const monitor = session("Monitor", "MONITOR");
const admin = session("Admin", "ADMIN");
const seasonId = randomUUID();
const otherSeasonId = randomUUID();
const plotId = randomUUID();

beforeAll(async () => {
  await migrateDatabase(connection);
  await db.insert(organizations).values({ id: owned.organizationId, slug: "workflow", name: "Workflow fixture", provenance: owned.provenance });
  await db.insert(users).values([proposer, officer, monitor, admin].map(({ actor }) => ({
    ...owned, id: actor.id, name: actor.name, email: actor.id + "@example.test", passwordHash: "fixture",
  })));
  await db.insert(cropSeasons).values([
    { ...owned, id: seasonId, code: "workflow", name: "Selected season", startsOn: "2025-01-01", endsOn: "2025-12-31" },
    { ...owned, id: otherSeasonId, code: "elsewhere", name: "Other season", startsOn: "2024-01-01", endsOn: "2024-12-31" },
  ]);
  const [farmer] = await db.insert(farmers).values({ ...owned, code: "F-WORKFLOW", name: "Fixture" }).returning();
  await db.insert(plots).values({ ...owned, id: plotId, farmerId: farmer.id, code: "PLT-WORKFLOW", district: "mueang nan",
    areaRai: "10", minLng: "100", maxLng: "100.1", minLat: "18", maxLat: "18.1",
    geometry: { type: "Polygon", coordinates: [[[100, 18], [100.1, 18], [100.1, 18.1], [100, 18.1], [100, 18]]] },
  });
});

afterAll(() => connection.close());

async function addCase(fields: Partial<typeof anomalyCases.$inferInsert> = {}) {
  const id = randomUUID();
  const [row] = await db.insert(anomalyCases).values({
    ...owned, id, code: "CASE-" + id, dedupeKey: id, type: "DEFORESTATION_RISK", severity: "HIGH",
    reasonCode: "FIXTURE", explanationTh: "ข้อมูลทดสอบ", detectedAt: new Date(), evidence: [], relatedEntities: {}, ...fields,
  }).returning();
  return row;
}

const proposal = { status: "RESOLVED_CONFIRMED", reason: "Original anomaly proposal" };
const decision = { action: "close", outcome: "ENCROACHMENT", reason: "Original review proposal" };
const sendBack = { action: "send_back", reason: "  Need another visit  " };

function visitForm() {
  const form = new FormData();
  form.set("visitedOn", "2025-12-01");
  form.set("notes", "Additional evidence");
  form.set("outcome", "ENCROACHMENT");
  return form;
}

it("R05 blocks other anomaly transitions while a confirmation is pending", async () => {
  const { id } = await addCase();
  await resolveAnomaly(db, proposer, id, proposal);
  await expect(resolveAnomaly(db, officer, id, { status: "IN_INVESTIGATION", reason: "Open investigation" }))
    .rejects.toMatchObject({ status: 409 });
  await expect(resolveAnomaly(db, officer, id, { status: "RESOLVED_FALSE_POSITIVE", reason: "Contradicting result" }))
    .rejects.toMatchObject({ status: 409 });
  await expect(readCase(db, officer.actor, id)).resolves.toMatchObject({
    row: { status: "NEW", confirmationProposedBy: proposer.actor.id, confirmationReason: proposal.reason },
  });
  await expect(resolveAnomaly(db, officer, id, { ...proposal, confirm: true }))
    .resolves.toMatchObject({ status: "RESOLVED_CONFIRMED", confirmedBy: officer.actor.id });

  const stale = await addCase({ status: "RESOLVED_FALSE_POSITIVE", confirmationProposedBy: proposer.actor.id,
    confirmationReason: proposal.reason });
  await expect(resolveAnomaly(db, officer, stale.id, { status: "CLOSED", reason: "Close the resolved case" }))
    .resolves.toMatchObject({ status: "CLOSED", confirmationProposedBy: null, confirmationReason: null });
});

it("R15 sends a review proposal back with a reason and lets the case be decided again", async () => {
  const { id } = await addCase();
  await decideCase(db, proposer, id, decision);
  await expect(recordVisit(db, proposer, id, visitForm())).rejects.toMatchObject({ status: 409 });
  await expect(decideCase(db, proposer, id, sendBack)).rejects.toMatchObject({ status: 403 });
  await expect(decideCase(db, monitor, id, sendBack)).rejects.toMatchObject({ status: 403 });
  await expect(decideCase(db, admin, id, sendBack)).rejects.toMatchObject({ status: 403 });
  await expect(decideCase(db, { ...officer, actor: { ...officer.actor, organizationId: randomUUID() } }, id, sendBack))
    .rejects.toMatchObject({ status: 404 });
  expect(() => decideCase(db, officer, id, { ...sendBack, reason: "  " })).toThrow();
  const [original] = await db.select().from(caseDecisions).where(eq(caseDecisions.caseId, id));

  vi.mocked(database).mockReturnValue(db);
  vi.mocked(requestUser).mockResolvedValue(officer.actor);
  const response = await reviewPost(new Request(`http://localhost/api/review/${id}`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(sendBack),
  }), { params: Promise.resolve({ id }) });
  expect(response.status).toBe(200);
  expect(await response.json()).toMatchObject({ awaitingConfirmation: false });
  await expect(readCase(db, officer.actor, id)).resolves.toMatchObject({ row: { status: "IN_INVESTIGATION" } });
  await expect(db.select().from(caseDecisions).where(eq(caseDecisions.caseId, id))).resolves.toEqual([]);
  const history = await db.select().from(auditLogs).where(eq(auditLogs.entityId, id));
  expect(history).toContainEqual(expect.objectContaining({ action: "SEND_BACK_REVIEW_DECISION", actorId: officer.actor.id,
    before: expect.objectContaining({ id: original.id, reason: decision.reason }), after: { reason: sendBack.reason.trim(), status: "IN_INVESTIGATION" } }));
  await expect(decideCase(db, officer, id, sendBack)).rejects.toMatchObject({ status: 409 });
  await expect(decideCase(db, officer, id, { action: "confirm" })).rejects.toMatchObject({ status: 409 });
  await expect(recordVisit(db, proposer, id, visitForm())).resolves.toMatchObject({ id: expect.any(String) });
  await expect(decideCase(db, proposer, id, { action: "close", outcome: "ENCROACHMENT" }))
    .resolves.toMatchObject({ awaitingConfirmation: true });
  await expect(decideCase(db, officer, id, { action: "confirm" })).resolves.toMatchObject({ awaitingConfirmation: false });
});

it("R15 returns a pending anomaly proposal to investigation and keeps the proposed result in audit", async () => {
  const { id } = await addCase();
  await resolveAnomaly(db, proposer, id, proposal);
  await expect(decideCase(db, officer, id, sendBack)).resolves.toMatchObject({ awaitingConfirmation: false });
  await expect(readCase(db, officer.actor, id)).resolves.toMatchObject({
    row: { status: "IN_INVESTIGATION", confirmationProposedBy: null, confirmationReason: null },
  });
  const history = await db.select().from(auditLogs).where(eq(auditLogs.entityId, id));
  expect(history).toContainEqual(expect.objectContaining({ action: "SEND_BACK_REVIEW_DECISION", actorId: officer.actor.id,
    before: expect.objectContaining({ confirmationProposedBy: proposer.actor.id, confirmationReason: proposal.reason }),
    after: { reason: sendBack.reason.trim(), status: "IN_INVESTIGATION" } }));
  await expect(recordVisit(db, proposer, id, visitForm())).resolves.toMatchObject({ id: expect.any(String) });
});

it("R09 reconciles a season queue with separate season and plot counts in reports", async () => {
  const baseline = await reviewQueue(db, monitor.actor, seasonId, {});
  await addCase({ plotId, seasonId });
  await addCase({ plotId });
  await addCase({ plotId, seasonId: otherSeasonId });
  await addCase({ plotId, seasonId, status: "CLOSED" });
  await addCase({ plotId, seasonId, type: "INSUFFICIENT_DATA", reasonCode: "LOW_CONFIDENCE" });

  const queue = await reviewQueue(db, monitor.actor, seasonId, {});
  const report = await seasonSummary(db, monitor.actor, "workflow");
  expect(queue.total).toBe(baseline.total + 2);
  expect(report.values).toMatchObject({ openCases: 1, openPlotCases: queue.total - 1 });
});

it("R11 hides historical Forestix references in the web audit read and the CSV response for MONITOR", async () => {
  const sourceId = "forestix-source-private";
  const entityId = randomUUID();
  const historical = { errors: [{ row: 2, error: `Plot ID ${sourceId} ไม่พบหรือซ้ำ` }], invalid: 1 };
  const audit = { ...owned, actorId: officer.actor.id, actorRoles: ["OFFICER" as const], entityId };
  await db.insert(auditLogs).values([
    { ...audit, action: "IMPORT_FORESTIX", entity: "import_jobs", before: historical, after: historical },
    { ...audit, action: "IMPORT_FORESTIX_SVG", entity: "evidence_files", after: { plotId, filename: sourceId + ".svg" } },
    { ...audit, action: "MODEL_RESULT_APPENDED", entity: "ml_analysis_results", after: { plotId, sourceFile: sourceId + ".json" } },
  ]);
  const items = await auditTrail(db, monitor.actor, { entityId });
  expect(JSON.stringify(items)).not.toContain(sourceId);
  expect(items.items.find(({ action }) => action === "IMPORT_FORESTIX")).toMatchObject({ after: { invalid: 1, errors: [{ row: 2 }] } });
  expect(JSON.stringify(await auditTrail(db, officer.actor, { entityId }))).toContain(sourceId);

  vi.mocked(database).mockReturnValue(db);
  const request = new Request(`http://localhost/api/reports/audit?entityId=${entityId}`);
  vi.mocked(requestUser).mockResolvedValue(monitor.actor);
  const csv = await auditCsv(request);
  expect(csv.status).toBe(200);
  expect(await csv.text()).not.toContain(sourceId);
  vi.mocked(requestUser).mockResolvedValue(officer.actor);
  expect(await (await auditCsv(request)).text()).toContain(sourceId);
});

it("R11 persists row numbers and error codes for new Forestix import errors", async () => {
  const sourceId = "unmatched-forestix-source";
  const form = new FormData();
  form.set("mode", "commit");
  form.set("predictions", new File([JSON.stringify([{ plot_id: sourceId, district: "mueang nan", area_rai: 10,
    pure_pixels: 10, is_small_plot: false, mod_a_class: "FOREST", mod_a_conf: 0.9, mod_a_prob_forest: 0.9,
    break_date: null, dndvi: null, dnbr: null, dvh: null, trigger_sensor: null, persistence_passed: false,
    model_status: "RED", max_yield_quota_kg: 0, evidence_svg: null }])], "predictions.json"));
  const result = await importForestix(db, officer, form);
  if (!("jobId" in result)) throw new Error("Expected committed import job");
  const [job] = await db.select().from(importJobs).where(eq(importJobs.id, result.jobId));
  const [entry] = await db.select().from(auditLogs).where(eq(auditLogs.entityId, job.id));
  const errors = [{ row: 1, code: "PLOT_ID_UNMATCHED_OR_DUPLICATE" }];
  expect(job.summary).toMatchObject({ errors });
  expect(entry.after).toMatchObject({ errors });
  expect(JSON.stringify([job.summary, entry.after])).not.toContain(sourceId);
});
