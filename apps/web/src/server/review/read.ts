import { and, desc, eq, inArray, isNotNull, isNull, or } from "drizzle-orm";
import { z } from "zod";
import { caseTypes } from "../../shared/domain";
import { reviewAgeDays, reviewStatuses } from "../../shared/review";
import { anomalyQuery, legacyFinding, openStatuses } from "../anomaly/service";
import { operatorRoles, orgScope, requireRole, type SessionUser } from "../auth/access";
import { anomalyCases, caseDecisions, fieldVisits, investigations, mlAnalysisResults, plots, userRoles, users } from "../db/schema";
import { missing, page, pageQuery, type Reader } from "../domain/context";
import { registry } from "../domain/data";
import { matchesPlotDistrict } from "../geo/pilot";
import type { Entities } from "../anomaly/detectors";
import { savedImagery } from "../imagery/review-evidence";
import { latestRisk } from "../risk/service";
import { feedbackLabel } from "./feedback";

export const queueInput = pageQuery.extend({
  type: z.enum(caseTypes).optional(), risk: z.enum(["LOW", "MEDIUM", "HIGH", "INSUFFICIENT_DATA"]).optional(),
  status: z.enum(["OPEN", ...reviewStatuses, "RESOLVED_FALSE_POSITIVE", "RESOLVED_CONFIRMED"]).optional(),
  severity: anomalyQuery.shape.severity, district: anomalyQuery.shape.district, assignee: z.union([z.enum(["none", "mine"]), z.uuid()]).optional(),
  age: z.enum(["recent", "older"]).optional(), plotId: z.uuid().optional(),
  limit: pageQuery.shape.limit.default(50),
});

export function activeOfficers(db: Reader, actor: SessionUser) {
  return db.select({ id: users.id, name: users.name }).from(users)
    .innerJoin(userRoles, and(eq(userRoles.userId, users.id), eq(userRoles.role, "OFFICER"), orgScope(userRoles.organizationId, actor)))
    .where(and(orgScope(users.organizationId, actor), eq(users.active, true))).orderBy(users.name, users.id);
}

export async function people(db: Reader, actor: SessionUser) {
  return db.select({ id: users.id, name: users.name }).from(users).where(orgScope(users.organizationId, actor))
    .orderBy(users.name, users.id);
}

const dayMs = 86_400_000;

function reviewCaseScope(actor: SessionUser, seasonId: string | undefined, includeClosed = false) {
  return and(orgScope(anomalyCases.organizationId, actor),
    seasonId ? or(isNull(anomalyCases.seasonId), eq(anomalyCases.seasonId, seasonId)) : undefined,
    includeClosed ? undefined : inArray(anomalyCases.status, openStatuses),
  );
}

export async function reviewCaseCounts(db: Reader, actor: SessionUser, seasonId?: string) {
  const cases = await db.select({ seasonId: anomalyCases.seasonId, type: anomalyCases.type, reasonCode: anomalyCases.reasonCode })
    .from(anomalyCases).where(reviewCaseScope(actor, seasonId));
  const open = cases.filter((row) => !legacyFinding(row));
  const openCases = open.filter((row) => row.seasonId === seasonId).length;
  return { openCases, openPlotCases: open.length - openCases };
}

export async function reviewQueue(db: Reader, actor: SessionUser, seasonId: string | undefined, input: unknown) {
  const query = queueInput.parse(input);
  const [cases, reg, risks, names] = await Promise.all([
    db.select({ row: anomalyCases, decisionId: caseDecisions.id }).from(anomalyCases)
      .leftJoin(caseDecisions, and(eq(caseDecisions.caseId, anomalyCases.id), orgScope(caseDecisions.organizationId, actor)))
      .where(and(reviewCaseScope(actor, seasonId, query.status === "CLOSED" || query.status?.startsWith("RESOLVED_")),
        query.type ? eq(anomalyCases.type, query.type) : undefined,
        query.severity ? eq(anomalyCases.severity, query.severity) : undefined,
        query.assignee === "none" ? isNull(anomalyCases.assigneeId) :
          query.assignee ? eq(anomalyCases.assigneeId, query.assignee === "mine" ? actor.id : query.assignee) : undefined,
      )),
    registry(db, actor), latestRisk(db, actor, seasonId), people(db, actor),
  ]);
  const today = Date.now();
  const metadata = new Map(reg.plots.map((plot) => [plot.id, plot]));
  const riskByPlot = new Map(risks.sort((a, b) => +a.analyzedAt - +b.analyzedAt).map((risk) => [risk.plotId, risk]));
  const nameById = new Map(names.map(({ id, name }) => [id, name]));
  const open = new Set<string>(openStatuses);
  const rank = { CRITICAL: 3, HIGH: 2, MEDIUM: 1, LOW: 0 };
  const rows = cases.filter(({ row }) => query.status === "CLOSED" || !legacyFinding(row)).flatMap(({ row, decisionId }) => {
    const status = !open.has(row.status) ? "CLOSED" : decisionId || (row.confirmationProposedBy && !row.confirmedBy)
      ? "AWAITING_CONFIRMATION" : row.status as "NEW" | "TRIAGED" | "IN_INVESTIGATION";
    const age = Math.max(0, Math.floor((today - +row.detectedAt) / dayMs));
    const plot = row.plotId ? metadata.get(row.plotId) : undefined;
    const assessment = row.plotId ? riskByPlot.get(row.plotId) : undefined;
    const risk = assessment?.level ?? (row.severity === "CRITICAL" ? "HIGH" : row.severity);
    const related = row.relatedEntities as Entities;
    const matchesStatus = !query.status || query.status === "OPEN" || query.status === status ||
      (status === "CLOSED" && query.status === row.status);
    if (!matchesStatus || (query.risk && query.risk !== risk)
      || (query.plotId && row.plotId !== query.plotId && !related.plotIds?.includes(query.plotId))
      || (query.district && !related.plotIds?.some((id) => {
        const relatedPlot = metadata.get(id);
        return relatedPlot && matchesPlotDistrict(relatedPlot, query.district!);
      }))
      || (query.q && ![row.code, row.reasonCode, row.explanationTh].join(" ").toLowerCase().includes(query.q.toLowerCase()))
      || (query.age === "recent" && age >= reviewAgeDays) || (query.age === "older" && age < reviewAgeDays)) return [];
    return [{ id: row.id, code: row.code, type: row.type, reasonCode: row.reasonCode, explanation: row.explanationTh,
      plotCode: plot?.code, assignee: row.assigneeId ? nameById.get(row.assigneeId) : undefined,
      status, age, severity: row.severity, detectedAt: row.detectedAt }];
  });
  rows.sort((a, b) => rank[b.severity] - rank[a.severity] || +a.detectedAt - +b.detectedAt || a.id.localeCompare(b.id));
  return { ...page(rows, query), people: names, plots: reg.plots.map(({ id, code }) => ({ id, code }))
    .sort((a, b) => a.code.localeCompare(b.code)) };
}

export async function readCase(db: Reader, actor: SessionUser, id: string) {
  const caseId = z.uuid().parse(id);
  const [[row], visits, [result], officers, names, [investigation]] = await Promise.all([
    db.select().from(anomalyCases).where(and(eq(anomalyCases.id, caseId), orgScope(anomalyCases.organizationId, actor))),
    db.select({ id: fieldVisits.id, visitedOn: fieldVisits.visitedOn, notes: fieldVisits.notes, outcome: fieldVisits.outcome,
      photoType: fieldVisits.photoType, createdBy: fieldVisits.createdBy, createdAt: fieldVisits.createdAt }).from(fieldVisits)
      .innerJoin(investigations, and(eq(fieldVisits.investigationId, investigations.id), orgScope(investigations.organizationId, actor)))
      .where(and(eq(investigations.caseId, caseId), orgScope(fieldVisits.organizationId, actor)))
      .orderBy(desc(fieldVisits.visitedOn), desc(fieldVisits.createdAt), desc(fieldVisits.id)),
    db.select({ decision: caseDecisions, modelStatus: mlAnalysisResults.modelStatus, modelMode: mlAnalysisResults.adapterMode,
      modelAt: mlAnalysisResults.analyzedAt }).from(caseDecisions)
      .leftJoin(mlAnalysisResults, and(eq(mlAnalysisResults.id, caseDecisions.modelResultId), orgScope(mlAnalysisResults.organizationId, actor)))
      .where(and(eq(caseDecisions.caseId, caseId), orgScope(caseDecisions.organizationId, actor))),
    activeOfficers(db, actor), people(db, actor),
    db.select({ id: investigations.id }).from(investigations)
      .where(and(eq(investigations.caseId, caseId), orgScope(investigations.organizationId, actor))).limit(1),
  ]);
  if (!row) throw missing("ไม่พบเคส");
  const decision = result && { ...result.decision, modelStatus: result.modelStatus, modelMode: result.modelMode,
    modelAt: result.modelAt, label: result.decision.closedAt ? feedbackLabel(result.modelStatus, result.decision.outcome) : null };
  return { row, visits, decision, officers, investigation, names: Object.fromEntries(names.map(({ id, name }) => [id, name])),
    imagery: savedImagery(row.evidence) };
}

export async function readPhoto(db: Reader, actor: SessionUser, id: string) {
  const [row] = await db.select({ bytes: fieldVisits.photo, contentType: fieldVisits.photoType }).from(fieldVisits)
    .where(and(eq(fieldVisits.id, z.uuid().parse(id)), orgScope(fieldVisits.organizationId, actor)));
  if (!row?.bytes || !row.contentType) throw missing("ไม่พบรูปลงพื้นที่");
  return { bytes: row.bytes, contentType: row.contentType };
}

export async function modelFeedback(db: Reader, actor: SessionUser) {
  requireRole(actor, operatorRoles);
  const rows = await db.select({
    caseId: anomalyCases.code, plotCode: plots.code, forestixRef: plots.forestixRef, modelStatus: mlAnalysisResults.modelStatus,
    modelMode: mlAnalysisResults.adapterMode, modelVersion: mlAnalysisResults.modelVersion, modelAnalyzedAt: mlAnalysisResults.analyzedAt,
    outcome: caseDecisions.outcome, caseDetectedAt: anomalyCases.detectedAt, visitedOn: fieldVisits.visitedOn,
    decidedAt: caseDecisions.createdAt, closedAt: caseDecisions.closedAt,
    imageryBefore: caseDecisions.imageryBefore, imageryAfter: caseDecisions.imageryAfter,
  }).from(caseDecisions)
    .innerJoin(anomalyCases, and(eq(anomalyCases.id, caseDecisions.caseId), orgScope(anomalyCases.organizationId, actor)))
    .innerJoin(plots, and(eq(plots.id, anomalyCases.plotId), orgScope(plots.organizationId, actor)))
    .innerJoin(mlAnalysisResults, and(eq(mlAnalysisResults.id, caseDecisions.modelResultId), orgScope(mlAnalysisResults.organizationId, actor)))
    .leftJoin(fieldVisits, and(eq(fieldVisits.id, caseDecisions.visitId), orgScope(fieldVisits.organizationId, actor)))
    .where(and(orgScope(caseDecisions.organizationId, actor), isNotNull(caseDecisions.closedAt), isNotNull(mlAnalysisResults.modelStatus)))
    .orderBy(desc(caseDecisions.closedAt), caseDecisions.id);
  return rows.map((row) => ({ ...row, label: feedbackLabel(row.modelStatus, row.outcome) }));
}
