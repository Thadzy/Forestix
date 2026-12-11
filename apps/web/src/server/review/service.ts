import { randomUUID } from "node:crypto";
import { and, desc, eq, inArray, notExists } from "drizzle-orm";
import { z } from "zod";
import { affectsPlotEligibility, caseModelEvidence, needsReviewConfirmation, visitOutcomes, type VisitOutcome } from "../../shared/review";
import { day } from "../../shared/monitoring";
import { openStatuses, refreshDetection } from "../anomaly/service";
import { accessiblePlot, operatorRoles, orgScope, requireDifferentConfirmer, requireRole } from "../auth/access";
import type { Database, Transaction } from "../db/client";
import { anomalyCases, caseDecisions, fieldVisits, investigations, mlAnalysisResults, plots, userRoles, users, yieldQuotas } from "../db/schema";
import { audit, conflict, invalid, missing, mutate, ownedBy, type Mutation } from "../domain/context";
import { RequestError } from "../http";
import { imageryEvidence, imageryPair, savedImagery } from "../imagery/review-evidence";
import { lockQuota, updateQuota } from "../quota/service";
import { effectiveEligibility, hasVerifiedTitle } from "../land-documents/eligibility";
import { feedbackLabel } from "./feedback";
import { visitPhoto } from "./photo";

type Case = typeof anomalyCases.$inferSelect;
type Decision = typeof caseDecisions.$inferSelect;
type Plot = typeof plots.$inferSelect;

const assignment = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("claim") }),
  z.strictObject({ action: z.literal("assign"), assigneeId: z.uuid() }),
]);
const notesLimit = 2000;
const visitInput = z.object({
  visitedOn: z.iso.date().refine((date) => date <= day(new Date()), "วันที่ลงพื้นที่ต้องไม่อยู่ในอนาคต"),
  notes: z.string().trim().min(1).max(notesLimit),
  outcome: z.enum(visitOutcomes),
});
const decisionInput = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("close"), outcome: z.enum(visitOutcomes),
    reason: z.string().trim().max(notesLimit).optional(), imagery: imageryPair.optional() }),
  z.strictObject({ action: z.literal("confirm") }),
  z.strictObject({ action: z.literal("send_back"), reason: z.string().trim().min(1).max(notesLimit) }),
]);

function currentCase(db: Database, ctx: Mutation, id: unknown, run: (tx: Transaction, row: Case) => Promise<unknown>, allowAnomalyProposal = false) {
  const caseId = z.uuid().parse(id);
  return mutate(db, ctx, operatorRoles, async (tx) => {
    const [row] = await tx.select().from(anomalyCases).where(and(
      orgScope(anomalyCases.organizationId, ctx.actor), eq(anomalyCases.id, caseId),
    )).for("update");
    if (!row) throw missing("ไม่พบเคส");
    if (!(openStatuses as readonly string[]).includes(row.status)) throw conflict("เคสนี้ปิดแล้ว");
    if (!allowAnomalyProposal && row.confirmationProposedBy && !row.confirmedBy) {
      throw conflict("มีผลตัดสินที่รอยืนยันในศูนย์ Anomaly");
    }
    return run(tx, row);
  });
}

function pendingDecision(tx: Transaction, ctx: Mutation, row: Case) {
  return tx.select().from(caseDecisions).where(and(
    eq(caseDecisions.caseId, row.id), orgScope(caseDecisions.organizationId, ctx.actor),
  )).limit(1).then(([decision]) => decision);
}

async function requireEditable(tx: Transaction, ctx: Mutation, row: Case) {
  if (await pendingDecision(tx, ctx, row)) throw conflict("เคสนี้รอเจ้าหน้าที่อีกคนยืนยัน");
}

async function updateCase(tx: Transaction, ctx: Mutation, row: Case, fields: Partial<Case>) {
  const [updated] = await tx.update(anomalyCases).set({ ...fields, updatedAt: new Date() })
    .where(and(eq(anomalyCases.id, row.id), orgScope(anomalyCases.organizationId, ctx.actor))).returning();
  return updated;
}

export function assignCase(db: Database, ctx: Mutation, id: unknown, input: unknown) {
  const body = assignment.parse(input);
  const assigneeId = body.action === "claim" ? ctx.actor.id : body.assigneeId;
  return currentCase(db, ctx, id, async (tx, row) => {
    await requireEditable(tx, ctx, row);
    if (row.assigneeId === assigneeId) return row;
    if (body.action === "claim" && row.assigneeId) throw conflict("เคสนี้มีผู้รับผิดชอบแล้ว");
    const [officer] = await tx.select({ id: users.id }).from(users)
      .innerJoin(userRoles, and(eq(userRoles.userId, users.id), orgScope(userRoles.organizationId, ctx.actor), eq(userRoles.role, "OFFICER")))
      .where(and(eq(users.id, assigneeId), orgScope(users.organizationId, ctx.actor), eq(users.active, true)));
    if (!officer) throw invalid("เลือกเจ้าหน้าที่ตรวจสอบที่ยังใช้งานอยู่");
    const updated = await updateCase(tx, ctx, row, { assigneeId, status: row.status === "NEW" ? "TRIAGED" : row.status });
    await audit(tx, ctx, body.action === "claim" ? "CLAIM_REVIEW_CASE" : "ASSIGN_REVIEW_CASE", "anomaly_cases", row.id, updated, row);
    return updated;
  });
}

async function caseVisits(tx: Transaction, ctx: Mutation, row: Case) {
  return tx.select({ id: fieldVisits.id, outcome: fieldVisits.outcome }).from(fieldVisits)
    .innerJoin(investigations, and(eq(fieldVisits.investigationId, investigations.id), orgScope(investigations.organizationId, ctx.actor)))
    .where(and(eq(investigations.caseId, row.id), orgScope(fieldVisits.organizationId, ctx.actor)))
    .orderBy(desc(fieldVisits.visitedOn), desc(fieldVisits.createdAt), desc(fieldVisits.id));
}

export async function recordVisit(db: Database, ctx: Mutation, id: unknown, form: FormData) {
  const data = visitInput.parse(Object.fromEntries(form));
  const photo = await visitPhoto(z.file().nullable().parse(form.get("photo")));
  return currentCase(db, ctx, id, async (tx, row) => {
    await requireEditable(tx, ctx, row);
    const [prior] = await tx.select().from(investigations)
      .where(and(eq(investigations.caseId, row.id), orgScope(investigations.organizationId, ctx.actor)))
      .orderBy(desc(investigations.createdAt), desc(investigations.id)).limit(1);
    const investigationId = prior?.id ?? randomUUID();
    if (prior) {
      await tx.update(investigations).set({ status: "FIELD_VISIT", updatedAt: new Date() })
        .where(eq(investigations.id, prior.id));
    } else {
      await tx.insert(investigations).values({
        ...ownedBy(ctx), id: investigationId, caseId: row.id,
        investigatorId: row.assigneeId ?? ctx.actor.id, status: "FIELD_VISIT",
      });
    }
    const visitId = randomUUID();
    await tx.insert(fieldVisits).values({ ...ownedBy(ctx), ...data, id: visitId, investigationId,
      photoType: photo?.contentType, photo: photo?.bytes });
    const updated = await updateCase(tx, ctx, row, { status: "IN_INVESTIGATION" });
    await audit(tx, ctx, "RECORD_FIELD_VISIT", "anomaly_cases", row.id, {
      ...data, visitId, investigationId, photoType: photo?.contentType ?? null, photoBytes: photo?.byteSize ?? 0,
      status: updated.status,
    }, { status: row.status, investigationStatus: prior?.status });
    return { id: visitId };
  });
}

function eligibilityFor(outcome: VisitOutcome) {
  if (outcome === "INSUFFICIENT") return null;
  return outcome === "ENCROACHMENT" ? "NOT_ELIGIBLE" : "ELIGIBLE";
}

async function finish(tx: Transaction, ctx: Mutation, row: Case, decision: Decision, plot: Plot | undefined, confirmedBy: string | null,
  modelStatus?: typeof mlAnalysisResults.$inferSelect.modelStatus) {
  const closedAt = new Date();
  const [closed] = await tx.update(caseDecisions).set({ closedAt, confirmedBy, updatedAt: closedAt })
    .where(eq(caseDecisions.id, decision.id)).returning();
  if (confirmedBy) await audit(tx, ctx, "CONFIRM_REVIEW_DECISION", "anomaly_cases", row.id, closed, decision);
  await tx.update(investigations).set({ status: "CLOSED", closedAt, updatedAt: closedAt })
    .where(and(eq(investigations.caseId, row.id), orgScope(investigations.organizationId, ctx.actor)));
  await updateCase(tx, ctx, row, { status: "CLOSED" });

  if (plot) {
    const plotScope = and(eq(plots.id, plot.id), orgScope(plots.organizationId, ctx.actor));
    const applies = affectsPlotEligibility(row.type);
    const eligibility = applies ? eligibilityFor(decision.outcome) : null;
    const [updated] = await tx.update(plots).set({
      finalVerifiedStatus: !applies ? undefined : eligibility === "ELIGIBLE" ? "VERIFIED_OK"
        : eligibility === "NOT_ELIGIBLE" ? "NOT_ELIGIBLE"
        : plot.finalVerifiedStatus === "PENDING" ? "INSUFFICIENT_DATA" : undefined,
      reviewEligibility: eligibility ?? undefined,
      procurementEligibility: eligibility ? effectiveEligibility(eligibility, await hasVerifiedTitle(tx, ctx, plot.id)) : undefined,
      updatedAt: closedAt,
    }).where(plotScope).returning();
    const eligibilityChanged = applies && plot.procurementEligibility !== updated.procurementEligibility;
    if (applies && (eligibilityChanged || plot.finalVerifiedStatus !== updated.finalVerifiedStatus)) {
      await audit(tx, ctx, "UPDATE_PLOT_ELIGIBILITY", "plots", plot.id,
        { caseId: row.id, eligibility: updated.procurementEligibility, final: updated.finalVerifiedStatus },
        { eligibility: plot.procurementEligibility, final: plot.finalVerifiedStatus });
    }
    if (eligibilityChanged) {
      const quotas = await tx.select({ seasonId: yieldQuotas.seasonId }).from(yieldQuotas)
        .where(and(eq(yieldQuotas.plotId, plot.id), orgScope(yieldQuotas.organizationId, ctx.actor)));
      const seasonIds = new Set(quotas.map(({ seasonId }) => seasonId));
      if (row.seasonId) seasonIds.add(row.seasonId);
      for (const seasonId of seasonIds) await updateQuota(tx, ctx, await lockQuota(tx, ctx, updated, seasonId), 0);
    }
    if (eligibilityChanged || (confirmedBy && modelStatus === "RED" && eligibility === "ELIGIBLE")) {
      await refreshDetection(tx, ctx);
    }

    // The preceding plot update holds its row lock, so simultaneous closes check in turn.
    const openCases = tx.select({ id: anomalyCases.id }).from(anomalyCases).where(and(
      eq(anomalyCases.plotId, plot.id), orgScope(anomalyCases.organizationId, ctx.actor),
      inArray(anomalyCases.status, openStatuses),
    ));
    await tx.update(plots).set({ investigationStatus: "CLOSED" }).where(and(plotScope, notExists(openCases)));
  }
  const label = feedbackLabel(modelStatus, decision.outcome);
  await audit(tx, ctx, "CLOSE_REVIEW_CASE", "anomaly_cases", row.id, { status: "CLOSED", ...closed, label }, { status: row.status });
  return { awaitingConfirmation: false, label, closedAt };
}

export function decideCase(db: Database, ctx: Mutation, id: unknown, input: unknown) {
  const body = decisionInput.parse(input);
  return currentCase(db, ctx, id, async (tx, row) => {
    if (body.action === "send_back") {
      requireRole(ctx.actor, ["OFFICER"]);
      const existing = await pendingDecision(tx, ctx, row);
      const anomalyProposal = row.confirmedBy ? null : row.confirmationProposedBy;
      const proposer = existing ? (existing.closedAt ? null : existing.createdBy) : anomalyProposal;
      if (!proposer) throw conflict("เคสนี้ไม่มีผลตัดสินที่รอยืนยัน");
      if (proposer === ctx.actor.id) throw new RequestError(403, "ให้เจ้าหน้าที่อีกคนส่งเคสกลับ");
      if (existing) await tx.delete(caseDecisions).where(eq(caseDecisions.id, existing.id));
      const updated = await updateCase(tx, ctx, row, {
        status: "IN_INVESTIGATION", confirmationProposedBy: null, confirmationReason: null,
      });
      await audit(tx, ctx, "SEND_BACK_REVIEW_DECISION", "anomaly_cases", row.id,
        { status: updated.status, reason: body.reason }, existing ?? {
          confirmationProposedBy: anomalyProposal, confirmationReason: row.confirmationReason, status: row.status,
        });
      return { awaitingConfirmation: false };
    }
    const [existing, plot] = await Promise.all([
      pendingDecision(tx, ctx, row),
      row.plotId ? accessiblePlot(tx, ctx.actor, row.plotId) : undefined,
    ]);
    if (body.action === "confirm") {
      if (!existing || existing.closedAt) throw conflict("เคสนี้ไม่มีผลตัดสินที่รอยืนยัน");
      requireDifferentConfirmer(ctx.actor, existing.createdBy);
      const [model] = existing.modelResultId && plot ? await tx.select({ status: mlAnalysisResults.modelStatus }).from(mlAnalysisResults)
        .where(and(eq(mlAnalysisResults.id, existing.modelResultId), eq(mlAnalysisResults.plotId, plot.id),
          orgScope(mlAnalysisResults.organizationId, ctx.actor))) : [];
      return finish(tx, ctx, row, existing, plot, ctx.actor.id, model?.status);
    }
    if (existing) throw conflict("เคสนี้รอเจ้าหน้าที่อีกคนยืนยัน");
    const modelEvidence = caseModelEvidence(row.evidence);
    const evidenceId = z.uuid().safeParse(modelEvidence?.id).data;
    const [visits, models, imagery] = await Promise.all([
      caseVisits(tx, ctx, row),
      plot && (!modelEvidence || evidenceId) ? tx.select({ id: mlAnalysisResults.id, status: mlAnalysisResults.modelStatus }).from(mlAnalysisResults)
        .where(and(eq(mlAnalysisResults.plotId, plot.id), orgScope(mlAnalysisResults.organizationId, ctx.actor),
          evidenceId ? eq(mlAnalysisResults.id, evidenceId) : undefined))
        .orderBy(desc(mlAnalysisResults.analyzedAt), desc(mlAnalysisResults.createdAt), desc(mlAnalysisResults.id)).limit(1) : [],
      plot && body.imagery ? imageryEvidence(tx, plot, body.imagery) : savedImagery(row.evidence),
    ]);
    const visit = visits[0];
    if ((!visit || visit.outcome !== body.outcome) && !body.reason) {
      throw invalid(visit ? "ระบุเหตุผลเมื่อผลตัดสินต่างจากผลลงพื้นที่ล่าสุด" : "บันทึกการลงพื้นที่หรือระบุเหตุผล");
    }
    const model = models[0];
    const [decision] = await tx.insert(caseDecisions).values({
      ...ownedBy(ctx), caseId: row.id, visitId: visit?.id, modelResultId: model?.id,
      outcome: body.outcome, reason: body.reason || null, eligibilityBefore: plot?.procurementEligibility,
      imageryBefore: imagery?.beforeDate, imageryAfter: imagery?.afterDate,
    }).returning();
    await audit(tx, ctx, "RECORD_REVIEW_DECISION", "anomaly_cases", row.id, decision);
    const eligibility = affectsPlotEligibility(row.type) ? plot?.procurementEligibility : undefined;
    if (needsReviewConfirmation(body.outcome, eligibility, model?.status === "RED")) {
      await updateCase(tx, ctx, row, { status: "IN_INVESTIGATION" });
      return { awaitingConfirmation: true };
    }
    return finish(tx, ctx, row, decision, plot, null, model?.status);
  }, body.action === "send_back");
}
