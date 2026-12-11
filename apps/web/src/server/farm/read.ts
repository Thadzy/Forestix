import { and, asc, desc, eq, sql } from "drizzle-orm";
import { plotScope, requireFarmer, type SessionUser } from "../auth/access";
import { mlAnalysisResults, plots, riskAssessments } from "../db/schema";
import type { Reader } from "../domain/context";

export async function farmerPlots(db: Reader, user: SessionUser, id?: string) {
  const actor = requireFarmer(user);
  const model = db.select({ status: mlAnalysisResults.modelStatus }).from(mlAnalysisResults)
    .where(and(eq(mlAnalysisResults.plotId, plots.id), eq(mlAnalysisResults.organizationId, plots.organizationId)))
    .orderBy(desc(mlAnalysisResults.analyzedAt), desc(mlAnalysisResults.createdAt), desc(mlAnalysisResults.id))
    .limit(1).as("farm_model");
  const risk = db.select({ level: riskAssessments.level }).from(riskAssessments)
    .where(and(eq(riskAssessments.plotId, plots.id), eq(riskAssessments.organizationId, plots.organizationId)))
    .orderBy(desc(riskAssessments.analyzedAt), desc(riskAssessments.createdAt), desc(riskAssessments.id))
    .limit(1).as("farm_risk");
  return db.select({
    id: plots.id, code: plots.code, geometry: plots.geometry, areaRai: plots.areaRai,
    district: plots.district, provenance: plots.provenance, finalVerifiedStatus: plots.finalVerifiedStatus,
    modelStatus: model.status, riskLevel: risk.level, procurementEligibility: plots.procurementEligibility,
    reviewEligibility: plots.reviewEligibility,
  }).from(plots).leftJoinLateral(model, sql`true`).leftJoinLateral(risk, sql`true`)
    .where(and(plotScope(actor), id ? eq(plots.id, id) : undefined)).orderBy(asc(plots.code));
}

export async function farmerPlot(db: Reader, actor: SessionUser, id: string) {
  const [plot] = await farmerPlots(db, actor, id);
  return plot;
}
