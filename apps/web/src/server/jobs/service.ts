import { timingSafeEqual } from "node:crypto";
import { and, asc, desc, eq, lt, or } from "drizzle-orm";
import { z } from "zod";
import { accessiblePlot, analysisRoles, orgScope, requireRole, type SessionUser } from "../auth/access";
import { limit } from "../auth/rate-limit";
import { refreshDetection } from "../anomaly/service";
import { lockOrganization } from "../domain/context";
import { writeAudit } from "../audit/write";
import { transact, type Database, type Transaction } from "../db/client";
import { analysisJobs, evidenceFiles, mlAnalysisResults, plots, plotVersions, userRoles, users } from "../db/schema";
import { configuredMode, getAdapter } from "../forestix/adapters";
import { cutoff, type ForestixResult } from "../forestix/contracts";
import { resultValues } from "../forestix/result";
import { uploadedPrediction } from "../forestix/import";
import { RequestError } from "../http";

const inputSchema = z.strictObject({ plotId: z.uuid(), cutoffDate: z.iso.date().default(cutoff) });
const jobIdSchema = z.uuid();
import { analysisMaxAttempts as maxAttempts } from "../../shared/domain";
const leaseMs = 5 * 60_000;
type Job = typeof analysisJobs.$inferSelect;

async function jobAudit(tx: Transaction, job: Job, action: string, user?: SessionUser, before?: string, ip?: string) {
  await writeAudit(tx, {
    organizationId: job.organizationId, actorId: user?.id ?? null, actorRoles: user?.roles ?? [],
    entity: "analysis_jobs", entityId: job.id, action, provenance: job.provenance, ip,
    ...(before ? { before: { state: before } } : {}),
    after: { state: job.state, attempt: job.attempt, outcome: job.outcome },
  });
}

export async function enqueueJob(db: Database, user: SessionUser | null, input: unknown, ip: string) {
  const actor = requireRole(user, analysisRoles);
  const parsed = inputSchema.parse(input);
  limit("mutation:" + actor.id, 120);

  return transact(db, async (tx) => {
    const plot = await accessiblePlot(tx, actor, parsed.plotId);
    if (!plot) throw new RequestError(404, "ไม่พบแปลง");
    // Serialize enqueue with other requests for this plot, including concurrent completion.
    await tx.select({ id: plots.id }).from(plots)
      .where(and(eq(plots.id, plot.id), orgScope(plots.organizationId, actor))).for("update");
    const [job] = await tx.insert(analysisJobs).values({
      ...parsed, organizationId: actor.organizationId, createdBy: actor.id,
      provenance: plot.provenance, adapterMode: plot.provenance === "FORESTIX_TRAIN" ? "OFFLINE" : configuredMode(),
    }).onConflictDoNothing().returning();
    if (!job) throw new RequestError(409, "แปลงนี้มีงานวิเคราะห์ที่ยังไม่จบ");
    await jobAudit(tx, job, "ANALYSIS_QUEUED", actor, undefined, ip);
    return job;
  });
}

export async function readJob(db: Database, user: SessionUser, rawId: unknown) {
  const id = jobIdSchema.parse(rawId);
  const [job] = await db.select().from(analysisJobs)
    .where(and(eq(analysisJobs.id, id), orgScope(analysisJobs.organizationId, user)));
  if (!job || !await accessiblePlot(db, user, job.plotId)) throw new RequestError(404, "ไม่พบงานวิเคราะห์");
  return job;
}

export async function listJobs(db: Database, user: SessionUser, rawLimit: unknown) {
  const count = z.coerce.number().int().min(1).max(100).default(25).parse(rawLimit);
  requireRole(user, analysisRoles);
  return db.select().from(analysisJobs).where(orgScope(analysisJobs.organizationId, user))
    .orderBy(desc(analysisJobs.createdAt)).limit(count);
}

export async function cancelJob(db: Database, user: SessionUser, rawId: unknown, ip: string) {
  requireRole(user, analysisRoles);
  limit("mutation:" + user.id, 120);
  return transact(db, async (tx) => {
    const id = jobIdSchema.parse(rawId);
    const [before] = await tx.select().from(analysisJobs)
      .where(and(eq(analysisJobs.id, id), orgScope(analysisJobs.organizationId, user))).for("update");
    if (!before) throw new RequestError(404, "ไม่พบงานวิเคราะห์");
    if (before.state !== "QUEUED" && before.state !== "PROCESSING") {
      throw new RequestError(409, "งานวิเคราะห์จบแล้ว");
    }
    const now = new Date();
    const [job] = await tx.update(analysisJobs).set({ state: "CANCELLED", updatedAt: now, completedAt: now })
      .where(and(eq(analysisJobs.id, id), orgScope(analysisJobs.organizationId, user))).returning();
    await jobAudit(tx, job, "ANALYSIS_CANCELLED", user, before.state, ip);
    return job;
  });
}

const expired = (now: Date) => and(eq(analysisJobs.state, "PROCESSING"), lt(analysisJobs.startedAt, new Date(now.valueOf() - leaseMs)));
const runnable = (now: Date) => or(eq(analysisJobs.state, "QUEUED"), expired(now));

async function claim(db: Database, id: string, organizationId: string) {
  const now = new Date();
  return transact(db, async (tx) => {
    const scope = and(eq(analysisJobs.id, id), eq(analysisJobs.organizationId, organizationId), runnable(now));
    const [before] = await tx.select().from(analysisJobs).where(scope).for("update");
    if (!before) return undefined;
    if (before.attempt >= maxAttempts) return before;
    const [job] = await tx.update(analysisJobs).set({
      state: "PROCESSING", attempt: before.attempt + 1, startedAt: now, updatedAt: now, error: null,
    }).where(scope).returning();
    await jobAudit(tx, job, "ANALYSIS_STARTED", undefined, before.state);
    return job;
  });
}

async function finish(db: Database, job: Job, result?: ForestixResult, exhausted = false,
  upload?: Awaited<ReturnType<typeof uploadedPrediction>>) {
  const now = new Date();
  const state = result ? "COMPLETED" : job.attempt < maxAttempts && job.adapterMode !== "LIVE" ? "QUEUED" : "FAILED";
  return transact(db, async (tx) => {
    const [owner] = state !== "QUEUED" && job.createdBy ? await tx.select({
      id: users.id, name: users.name, supplierId: users.supplierId, organizationId: users.organizationId,
    }).from(users).where(and(eq(users.id, job.createdBy), eq(users.organizationId, job.organizationId))) : [];
    const roles = owner ? await tx.select({ role: userRoles.role }).from(userRoles)
      .where(and(eq(userRoles.userId, owner.id), eq(userRoles.organizationId, job.organizationId))) : [];
    const actor = owner ? { ...owner, roles: roles.map(({ role }) => role), sessionId: job.id } : undefined;
    if (actor) await lockOrganization(tx, actor);
    const [current] = await tx.update(analysisJobs).set({
      state, completedAt: state === "QUEUED" ? null : now, updatedAt: now,
      error: state === "FAILED" ? (exhausted ? "งานวิเคราะห์หมดเวลาที่กำหนด"
        : job.adapterMode === "LIVE" ? "LIVE ยังไม่ได้ตรวจสอบกับ endpoint จริง" : "วิเคราะห์แปลงไม่สำเร็จ") : null,
      outcome: result ? (result.model_status ? "RESULT" : "NO_RESULT") : null,
    }).where(and(
      eq(analysisJobs.id, job.id), eq(analysisJobs.organizationId, job.organizationId),
      eq(analysisJobs.state, "PROCESSING"), eq(analysisJobs.attempt, job.attempt),
    )).returning();
    if (!current) return;
    if (result) {
      const hit = job.adapterMode === "OFFLINE" && "area_rai" in result;
      const [evidence] = hit && !upload ? await tx.select({ id: evidenceFiles.id }).from(evidenceFiles)
        .where(and(eq(evidenceFiles.plotId, job.plotId), eq(evidenceFiles.organizationId, job.organizationId))).limit(1) : [];
      const [analysis] = await tx.insert(mlAnalysisResults).values({
        ...resultValues(result, job.adapterMode), plotId: job.plotId, jobId: job.id, evidenceId: evidence?.id,
        organizationId: job.organizationId, createdBy: job.createdBy, analyzedAt: now,
        provenance: job.adapterMode === "MOCK" ? "MOCK" : hit ? "FORESTIX_TRAIN" : job.provenance,
        ...(upload ? { evidenceId: upload.evidenceId, provenance: upload.provenance, sourceFile: upload.sourceFile, modelVersion: upload.modelVersion } : {}),
      }).returning();
      await writeAudit(tx, {
        organizationId: job.organizationId, actorId: null, actorRoles: [], entity: "ml_analysis_results",
        entityId: analysis.id, action: "MODEL_RESULT_APPENDED", provenance: analysis.provenance,
        after: { jobId: job.id, plotId: job.plotId, modelStatus: analysis.modelStatus, adapterMode: analysis.adapterMode },
      });
    }
    await jobAudit(tx, current, "ANALYSIS_" + state, undefined, "PROCESSING");
    if (actor) await refreshDetection(tx, { actor, provenance: job.provenance === "SYNTHETIC" ? "SYNTHETIC" : "USER" });
  });
}

export async function runJob(db: Database, id: string, organizationId: string) {
  const job = await claim(db, id, organizationId);
  if (!job) return;
  if (job.attempt >= maxAttempts && job.startedAt && Date.now() - +job.startedAt > leaseMs) {
    await finish(db, job, undefined, true);
    return;
  }
  const [plot] = await db.select().from(plots)
    .where(and(eq(plots.id, job.plotId), eq(plots.organizationId, job.organizationId)));
  let result: ForestixResult | undefined;
  let upload: Awaited<ReturnType<typeof uploadedPrediction>>;
  try {
    if (!plot) throw new Error("Plot unavailable");
    const [initialPlot] = job.adapterMode === "OFFLINE" && plot.provenance === "FORESTIX_TRAIN"
      ? await db.select({ geometry: plotVersions.geometry }).from(plotVersions)
        .where(and(eq(plotVersions.plotId, plot.id), eq(plotVersions.organizationId, plot.organizationId), eq(plotVersions.version, 1)))
      : [];
    upload = job.adapterMode === "OFFLINE" ? await uploadedPrediction(db, job) : undefined;
    if (upload) result = upload.result;
    else if (job.adapterMode === "OFFLINE" && (!plot.forestixRef || !initialPlot
      || JSON.stringify(plot.geometry) !== JSON.stringify(initialPlot.geometry))) {
      result = { plot_id: plot.code, model_status: null };
    } else {
      result = (await getAdapter(job.adapterMode).submit({
        plotId: job.adapterMode === "OFFLINE" ? plot.forestixRef! : plot.code,
        district: plot.district, geometry: plot.geometry, cutoffDate: job.cutoffDate,
      })).result;
    }
  } catch {
    // The state and retry policy are persisted by finish; raw adapter errors are private.
  }
  await finish(db, job, result, false, upload);
}

export async function tickJobs(db: Database) {
  const available = await db.select({ id: analysisJobs.id, organizationId: analysisJobs.organizationId }).from(analysisJobs)
    .where(runnable(new Date())).orderBy(asc(analysisJobs.createdAt)).limit(10);
  for (const job of available) await runJob(db, job.id, job.organizationId);
  return available.length;
}

export function requireCron(authorization: string | null) {
  const secret = process.env.CRON_SECRET;
  if (!secret) throw new RequestError(503, "ยังไม่ได้ตั้งค่าตัวรันงานตามเวลา");
  const expected = Buffer.from("Bearer " + secret);
  const received = Buffer.from(authorization ?? "");
  if (expected.length !== received.length || !timingSafeEqual(expected, received)) {
    throw new RequestError(401, "กรุณายืนยันตัวตน");
  }
}
