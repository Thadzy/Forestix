import { and, desc, eq, exists, inArray, isNotNull, type SQLWrapper, sql } from "drizzle-orm";
import { landReviewTypes } from "../../shared/review";
import { orgScope, type SessionUser } from "../auth/access";
import * as s from "../db/schema";
import type { Reader } from "./context";

type RegistryScope = {
  plotIds: string[]; seasonIds: string[]; supplierIds?: string[]; vehicleIds?: string[];
  validationOnly?: boolean;
};

export async function registry(db: Reader, actor: SessionUser, scope?: RegistryScope) {
  const byId = (column: SQLWrapper, ids?: string[]) => scope ? inArray(column, ids ?? []) : undefined;
  const plotFilter = byId(s.plots.id, scope?.plotIds);
  const [plots, farmers, versions, geometryVersions, models, jobs, seasons, suppliers, vehicles] = await Promise.all([
    db.select().from(s.plots).where(and(orgScope(s.plots.organizationId, actor), plotFilter)),
    db.select().from(s.farmers).where(and(orgScope(s.farmers.organizationId, actor), scope
      ? inArray(s.farmers.id, db.select({ id: s.plots.farmerId }).from(s.plots)
        .where(and(orgScope(s.plots.organizationId, actor), plotFilter))) : undefined)),
    scope ? [] : db.selectDistinctOn([s.plotVersions.plotId], {
      plotId: s.plotVersions.plotId, version: s.plotVersions.version,
    }).from(s.plotVersions).where(orgScope(s.plotVersions.organizationId, actor))
      .orderBy(s.plotVersions.plotId, desc(s.plotVersions.version)),
    scope?.validationOnly ? [] : db.selectDistinctOn([s.plotVersions.plotId], { plotId: s.plotVersions.plotId, createdAt: s.plotVersions.createdAt })
      .from(s.plotVersions).where(and(orgScope(s.plotVersions.organizationId, actor),
        byId(s.plotVersions.plotId, scope?.plotIds),
        sql`${s.plotVersions.attributes}->>'geometryChanged' is distinct from 'false'`))
      .orderBy(s.plotVersions.plotId, desc(s.plotVersions.version)),
    db.selectDistinctOn([s.mlAnalysisResults.plotId], {
      id: s.mlAnalysisResults.id, plotId: s.mlAnalysisResults.plotId, modelStatus: s.mlAnalysisResults.modelStatus,
      analyzedAt: s.mlAnalysisResults.analyzedAt, modAConf: s.mlAnalysisResults.modAConf,
      evidenceId: s.mlAnalysisResults.evidenceId, adapterMode: s.mlAnalysisResults.adapterMode,
      provenance: s.mlAnalysisResults.provenance, jobStartedAt: s.analysisJobs.startedAt,
      confirmedFalsePositive: sql<boolean>`(${s.mlAnalysisResults.modelStatus} = 'RED' and ${exists(
        db.select({ id: s.caseDecisions.id }).from(s.caseDecisions)
          .innerJoin(s.anomalyCases, and(eq(s.anomalyCases.id, s.caseDecisions.caseId),
            eq(s.anomalyCases.plotId, s.mlAnalysisResults.plotId), orgScope(s.anomalyCases.organizationId, actor),
            inArray(s.anomalyCases.type, landReviewTypes)))
          .where(and(eq(s.caseDecisions.modelResultId, s.mlAnalysisResults.id), orgScope(s.caseDecisions.organizationId, actor),
            eq(s.caseDecisions.outcome, "NO_ENCROACHMENT"), isNotNull(s.caseDecisions.closedAt), isNotNull(s.caseDecisions.confirmedBy))),
      )})`,
    }).from(s.mlAnalysisResults)
      .leftJoin(s.analysisJobs, and(eq(s.analysisJobs.id, s.mlAnalysisResults.jobId), orgScope(s.analysisJobs.organizationId, actor)))
      .where(and(orgScope(s.mlAnalysisResults.organizationId, actor), byId(s.mlAnalysisResults.plotId, scope?.plotIds)))
      .orderBy(s.mlAnalysisResults.plotId, desc(s.mlAnalysisResults.analyzedAt), desc(s.mlAnalysisResults.createdAt), desc(s.mlAnalysisResults.id)),
    scope?.validationOnly ? [] : db.selectDistinctOn([s.analysisJobs.plotId], {
      plotId: s.analysisJobs.plotId, id: s.analysisJobs.id, state: s.analysisJobs.state, outcome: s.analysisJobs.outcome,
    }).from(s.analysisJobs).where(and(orgScope(s.analysisJobs.organizationId, actor), byId(s.analysisJobs.plotId, scope?.plotIds),
      inArray(s.analysisJobs.state, ["COMPLETED", "FAILED"])))
      .orderBy(s.analysisJobs.plotId, desc(s.analysisJobs.createdAt), desc(s.analysisJobs.id)),
    db.select().from(s.cropSeasons).where(and(orgScope(s.cropSeasons.organizationId, actor), byId(s.cropSeasons.id, scope?.seasonIds))),
    scope && !scope.supplierIds?.length ? [] : db.select().from(s.suppliers)
      .where(and(orgScope(s.suppliers.organizationId, actor), byId(s.suppliers.id, scope?.supplierIds))),
    scope && !scope.vehicleIds?.length ? [] : db.select().from(s.vehicles)
      .where(and(orgScope(s.vehicles.organizationId, actor), byId(s.vehicles.id, scope?.vehicleIds))),
  ]);
  const farmerById = indexById(farmers);
  const modelByPlot = new Map(models.map((row) => [row.plotId, row]));
  const jobByPlot = new Map(jobs.map((row) => [row.plotId, row]));
  const versionByPlot = new Map(versions.map((row) => [row.plotId, row]));
  const geometryByPlot = new Map(geometryVersions.map((row) => [row.plotId, row.createdAt]));
  return {
    plots: plots.map((plot) => {
      const model = modelByPlot.get(plot.id);
      const version = versionByPlot.get(plot.id);
      const geometryChangedAt = geometryByPlot.get(plot.id);
      return {
        ...plot, model, analysisJob: jobByPlot.get(plot.id), version: version?.version ?? 1,
        stale: !!(model && geometryChangedAt && geometryChangedAt > (model.jobStartedAt ?? model.analyzedAt)),
        farmer: farmerById.get(plot.farmerId),
      };
    }), farmers, seasons, suppliers, vehicles,
  };
}

export type Registry = Awaited<ReturnType<typeof registry>>;
export type RegistryPlot = Registry["plots"][number];
export const indexById = <T extends { id: string }>(rows: readonly T[]) => new Map(rows.map((row) => [row.id, row]));

export async function commerce(db: Reader, actor: SessionUser, seasonId?: string, includeIntakes = true) {
  const seasonLots = seasonId ? db.select({ id: s.lots.id }).from(s.lots).where(and(
    orgScope(s.lots.organizationId, actor), eq(s.lots.seasonId, seasonId),
  )) : undefined;
  const [transactions, lots, edges, intakes, ledger, quotas] = await Promise.all([
    db.select().from(s.transactions).where(and(orgScope(s.transactions.organizationId, actor),
      seasonId ? eq(s.transactions.seasonId, seasonId) : undefined)),
    db.select().from(s.lots).where(and(orgScope(s.lots.organizationId, actor),
      seasonId ? eq(s.lots.seasonId, seasonId) : undefined)),
    db.select().from(s.lotTransfers).where(and(orgScope(s.lotTransfers.organizationId, actor),
      seasonLots && inArray(s.lotTransfers.parentLotId, seasonLots),
      seasonLots && inArray(s.lotTransfers.childLotId, seasonLots))),
    includeIntakes ? db.select().from(s.factoryIntakes).where(and(orgScope(s.factoryIntakes.organizationId, actor),
      seasonLots && inArray(s.factoryIntakes.lotId, seasonLots))) : [],
    db.select().from(s.stockLedger).where(and(orgScope(s.stockLedger.organizationId, actor),
      seasonId ? eq(s.stockLedger.seasonId, seasonId) : undefined)),
    db.select().from(s.yieldQuotas).where(and(orgScope(s.yieldQuotas.organizationId, actor),
      seasonId ? eq(s.yieldQuotas.seasonId, seasonId) : undefined)),
  ]);
  const lotById = indexById(lots);
  return {
    transactions, lots, ledger, quotas,
    edges: edges.filter((row) => lotById.has(row.parentLotId) && lotById.has(row.childLotId)),
    intakes: intakes.filter((row) => lotById.has(row.lotId)),
  };
}

export type Commerce = Awaited<ReturnType<typeof commerce>>;
export type TxnRow = Commerce["transactions"][number];
export type LotRow = Commerce["lots"][number];
export type LedgerRow = Commerce["ledger"][number];

export function posted(row: TxnRow) {
  return row.status === "ACTIVE" || row.status === "SUSPECTED_DUPLICATE" && row.duplicateDecision === "DISTINCT";
}
