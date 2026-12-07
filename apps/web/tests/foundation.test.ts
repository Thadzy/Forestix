import { randomBytes } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { analysisRoles, requireRole, type SessionUser } from "@/server/auth/access";
import { signIn, signOut, userFromToken } from "@/server/auth/sessions";
import { createDatabase } from "@/server/db/client";
import { auditLogs, groundTruthLabels, mlAnalysisResults, plots } from "@/server/db/schema";
import { cancelJob, enqueueJob, readJob, requireCron, runJob, tickJobs } from "@/server/jobs/service";
import { searchRecords } from "@/server/search";
import { demoAccounts } from "@/shared/domain";
import { migrateDatabase } from "../../../database/migrate";
import { seedDatabase, seedUuid } from "../../../database/seed";

const connection = createDatabase({ url: "", dataDir: "memory://" });
const db = connection.db;
const password = randomBytes(18).toString("base64url");
const actor = (role: SessionUser["roles"][number]): SessionUser => ({
  id: seedUuid("user:" + role), roles: [role], organizationId: seedUuid("organization"),
  name: role, sessionId: seedUuid("test-session:" + role),
  supplierId: role === "COLLECTOR" ? seedUuid("collector:0") : role === "AGGREGATOR" ? seedUuid("network:0") : null,
});
const testPlot = seedUuid("plot:G2-MC-002");
const syntheticPlot = seedUuid("plot:PLOT-SYN-0001");
let seeded: Awaited<ReturnType<typeof seedDatabase>>;

beforeAll(async () => {
  await migrateDatabase(connection);
  seeded = await seedDatabase(db, password);
});

afterAll(async () => { await connection.close(); });

describe("PGlite foundation", () => {
  it("idempotently seeds the same counts, data provenance and distinct ground truth", async () => {
    expect(await seedDatabase(db, password)).toEqual(seeded);
    expect(seeded).toMatchObject({
      organizations: 1, users: 7, seasons: 3, plots: 200, forestixPlots: 93, syntheticPlots: 107,
      farmers: 120, collectors: 12, aggregatorsAndSilos: 4, factories: 1, vehicles: 15, transactions: 1000,
      evidenceFiles: 93, syntheticAnomalyLabels: 112, mlReferenceLabels: 93,
      purchases: 840, eligiblePurchases: 672,
    });
    expect(seeded.eligibleGreenPlots / seeded.greenPlots).toBeCloseTo(0.6, 2);
    const [truth] = await db.select().from(groundTruthLabels)
      .where(and(eq(groundTruthLabels.plotId, testPlot), eq(groundTruthLabels.type, "ML_REFERENCE")));
    const [model] = await db.select().from(mlAnalysisResults).where(eq(mlAnalysisResults.plotId, testPlot));
    expect(truth.expected).toEqual({ label_class: "G2" });
    expect(model.raw).not.toHaveProperty("label_class");
    expect(model.provenance).toBe("FORESTIX_TRAIN");
    await expect(db.update(mlAnalysisResults).set({ modelStatus: "RED" }).where(eq(mlAnalysisResults.id, model.id)))
      .rejects.toThrow();
    await expect(db.delete(auditLogs).where(eq(auditLogs.action, "SEED_DEMO"))).rejects.toThrow();
  });

  it("returns HTTP 403 for roles without analysis access, including on enqueue", async () => {
    expect(() => requireRole(actor("VIEWER"), analysisRoles)).toThrow(expect.objectContaining({ status: 403 }));
    await expect(enqueueJob(db, actor("COLLECTOR"), { plotId: testPlot }, "test")).rejects.toMatchObject({ status: 403 });
  });

  it("restricts search by organization and supplier network", async () => {
    const admin = actor("ADMIN");
    const collector = actor("COLLECTOR");
    const visible = await searchRecords(db, collector, "F-SYN-0001");
    const hidden = await searchRecords(db, collector, "F-SYN-0002");
    expect(visible.farmers).toHaveLength(1);
    expect(hidden.farmers).toHaveLength(0);
    const stranger = { ...admin, organizationId: seedUuid("another org") };
    expect(await searchRecords(db, stranger, "G2-MC-002")).toEqual({ plots: [], farmers: [] });
    expect(await searchRecords(db, admin, "%")).toEqual({ plots: [], farmers: [] });
  });

  it("creates a session, returns its role and revokes it with audit events", async () => {
    const { email } = demoAccounts.find(({ role }) => role === "REVIEWER")!;
    const token = await signIn(db, { email, password }, "auth-test");
    const user = await userFromToken(token, db);
    expect(user?.roles).toEqual(["REVIEWER"]);
    await signOut(db, user!, "auth-test");
    expect(await userFromToken(token, db)).toBeNull();
    const entries = await db.select().from(auditLogs).where(eq(auditLogs.entityId, user!.sessionId));
    expect(entries.map(({ action }) => action).sort()).toEqual(["LOGIN", "LOGOUT"]);
    expect(entries.every(({ ipHash }) => /^[a-f0-9]{64}$/.test(ipHash ?? ""))).toBe(true);
  });

  it("runs each job once, appends real or no-result records and scopes access", async () => {
    const user = actor("REVIEWER");
    const job = await enqueueJob(db, user, { plotId: testPlot }, "test");
    await expect(enqueueJob(db, user, { plotId: testPlot }, "test")).rejects.toMatchObject({ status: 409 });
    await Promise.all([runJob(db, job.id, job.organizationId), runJob(db, job.id, job.organizationId)]);
    expect(await readJob(db, user, job.id)).toMatchObject({ state: "COMPLETED", outcome: "RESULT", attempt: 1 });
    await expect(readJob(db, { ...user, organizationId: seedUuid("another org") }, job.id)).rejects.toMatchObject({ status: 404 });
    expect(await db.select().from(mlAnalysisResults).where(eq(mlAnalysisResults.plotId, testPlot))).toHaveLength(2);
    const [plot] = await db.select().from(plots).where(eq(plots.id, testPlot));
    expect(plot.finalVerifiedStatus).toBe("PENDING");
    const missing = await enqueueJob(db, user, { plotId: syntheticPlot }, "test");
    expect(await tickJobs(db)).toBe(1);
    expect(await readJob(db, user, missing.id)).toMatchObject({ state: "COMPLETED", outcome: "NO_RESULT" });
    const [result] = await db.select().from(mlAnalysisResults).where(eq(mlAnalysisResults.jobId, missing.id));
    expect(result.modelStatus).toBeNull();
    const cancelled = await enqueueJob(db, user, { plotId: syntheticPlot }, "test");
    await cancelJob(db, user, cancelled.id, "test");
    await runJob(db, cancelled.id, cancelled.organizationId);
    expect(await readJob(db, user, cancelled.id)).toMatchObject({ state: "CANCELLED", attempt: 0 });
  });

  it("authenticates the cron runner by its configured bearer secret", () => {
    vi.stubEnv("CRON_SECRET", randomBytes(20).toString("hex"));
    try {
      expect(() => requireCron(null)).toThrow(expect.objectContaining({ status: 401 }));
      expect(() => requireCron("Bearer " + process.env.CRON_SECRET)).not.toThrow();
    } finally { vi.unstubAllEnvs(); }
  });
});
