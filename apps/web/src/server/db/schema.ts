import { sql } from "drizzle-orm";
import {
  boolean, check, customType, date, doublePrecision, index, integer, jsonb, numeric,
  pgEnum, pgTable, text, timestamp, unique, uniqueIndex, uuid, type AnyPgColumn,
} from "drizzle-orm/pg-core";
import {
  adapterModes, anomalyTypes, caseTypes, jobStates, modelStatuses, roleCodes, type PlotGeometry, type Role,
} from "../../shared/domain";
import { visitOutcomes } from "../../shared/review";
import { uploadLimit } from "../../shared/operations";

export const provenance = pgEnum("provenance", ["FORESTIX_TRAIN", "SYNTHETIC", "MOCK", "USER"]);
export const roleCode = pgEnum("role_code", roleCodes);
export const supplierType = pgEnum("supplier_type", ["COLLECTOR", "AGGREGATOR", "SILO", "TRANSPORTER", "FACTORY"]);
export const lotTransferKind = pgEnum("lot_transfer_kind", ["MERGE", "SPLIT", "MOVE"]);
export const transactionType = pgEnum("transaction_type", ["PURCHASE", "TRANSFER", "INTAKE", "CANCELLATION", "RETURN", "ADJUSTMENT"]);
export const transactionStatus = pgEnum("transaction_status", ["ACTIVE", "CANCELLED", "SUSPECTED_DUPLICATE", "REJECTED", "PENDING_APPROVAL"]);
export const ledgerMovement = pgEnum("ledger_movement", ["OPENING", "IN", "OUT", "LOSS", "ADJUSTMENT"]);
export const modelStatus = pgEnum("model_status", modelStatuses);
export const adapterMode = pgEnum("adapter_mode", adapterModes);
export const jobState = pgEnum("job_state", jobStates);
export const finalStatus = pgEnum("final_status", ["VERIFIED_OK", "NOT_ELIGIBLE", "INSUFFICIENT_DATA", "PENDING"]);
export const eligibility = pgEnum("procurement_eligibility", ["ELIGIBLE", "NOT_ELIGIBLE", "PENDING_REVIEW", "SUSPENDED"]);
export const investigationState = pgEnum("investigation_state", ["NONE", "OPEN", "IN_REVIEW", "WAITING_INFO", "FIELD_VISIT", "DECIDED", "APPEALED", "CLOSED"]);
export const riskLevel = pgEnum("risk_level", ["LOW", "MEDIUM", "HIGH", "INSUFFICIENT_DATA"]);
export const anomalyType = pgEnum("anomaly_type", caseTypes);
export const labelType = pgEnum("label_type", ["ML_REFERENCE", ...anomalyTypes]);
export const severity = pgEnum("severity", ["LOW", "MEDIUM", "HIGH", "CRITICAL"]);
export const caseStatus = pgEnum("case_status", ["NEW", "TRIAGED", "IN_INVESTIGATION", "RESOLVED_FALSE_POSITIVE", "RESOLVED_CONFIRMED", "CLOSED"]);
export const appealStatus = pgEnum("appeal_status", ["OPEN", "IN_REVIEW", "DECIDED", "CLOSED"]);
export const visitOutcome = pgEnum("visit_outcome", visitOutcomes);

const weight = () => numeric({ precision: 14, scale: 3 });

export const organizations = pgTable("organizations", {
  id: uuid().primaryKey().defaultRandom(),
  slug: text().notNull().unique(),
  name: text().notNull(),
  provenance: provenance().notNull(),
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
});

export const roles = pgTable("roles", {
  code: roleCode().primaryKey(),
  provenance: provenance().notNull(),
});

function owned() {
  return {
    id: uuid().primaryKey().defaultRandom(),
    organizationId: uuid().notNull().references(() => organizations.id),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    createdBy: uuid().references((): AnyPgColumn => users.id),
    provenance: provenance().notNull(),
  };
}

export const users = pgTable("users", {
  ...owned(),
  email: text().notNull().unique(),
  name: text().notNull(),
  passwordHash: text().notNull(),
  supplierId: uuid().references(() => suppliers.id),
  active: boolean().notNull().default(true),
}, (t) => [
  index().on(t.organizationId),
  index().on(t.createdBy),
  index().on(t.supplierId),
]);

export const userRoles = pgTable("user_roles", {
  ...owned(),
  userId: uuid().notNull().references(() => users.id),
  role: roleCode().notNull().references(() => roles.code),
}, (t) => [
  index().on(t.organizationId),
  index().on(t.createdBy),
  index().on(t.userId),
  index().on(t.role),
  unique().on(t.userId, t.role),
]);

export const sessions = pgTable("sessions", {
  ...owned(),
  userId: uuid().notNull().references(() => users.id),
  tokenHash: text().notNull().unique(),
  expiresAt: timestamp({ withTimezone: true }).notNull(),
  revokedAt: timestamp({ withTimezone: true }),
}, (t) => [
  index().on(t.organizationId),
  index().on(t.createdBy),
  index().on(t.userId),
  index().on(t.expiresAt),
]);

export const suppliers = pgTable("suppliers", {
  ...owned(),
  code: text().notNull(),
  name: text().notNull(),
  type: supplierType().notNull(),
  parentSupplierId: uuid().references((): AnyPgColumn => suppliers.id),
}, (t) => [
  index().on(t.organizationId),
  index().on(t.createdBy),
  index().on(t.parentSupplierId),
  unique().on(t.organizationId, t.code),
]);

export const farmers = pgTable("farmers", {
  ...owned(),
  code: text().notNull(),
  name: text().notNull(),
  supplierId: uuid().references(() => suppliers.id),
  phone: text(),
}, (t) => [
  index().on(t.organizationId),
  index().on(t.createdBy),
  index().on(t.supplierId),
  unique().on(t.organizationId, t.code),
]);

export const plots = pgTable("plots", {
  ...owned(),
  code: text().notNull(),
  forestixRef: text(),
  farmerId: uuid().notNull().references(() => farmers.id),
  district: text().notNull(),
  areaRai: weight().notNull(),
  geometry: jsonb().$type<PlotGeometry>().notNull(),
  minLng: numeric({ precision: 11, scale: 8 }).notNull(),
  minLat: numeric({ precision: 11, scale: 8 }).notNull(),
  maxLng: numeric({ precision: 11, scale: 8 }).notNull(),
  maxLat: numeric({ precision: 11, scale: 8 }).notNull(),
  finalVerifiedStatus: finalStatus().notNull().default("PENDING"),
  procurementEligibility: eligibility().notNull().default("PENDING_REVIEW"),
  investigationStatus: investigationState().notNull().default("NONE"),
}, (t) => [
  index().on(t.organizationId),
  index().on(t.createdBy),
  index().on(t.farmerId),
  unique().on(t.organizationId, t.code),
  index().on(t.organizationId, t.minLng, t.maxLng, t.minLat, t.maxLat),
]);

const bytea = customType<{ data: Buffer; driverData: Uint8Array }>({
  dataType: () => "bytea",
  fromDriver: (value) => Buffer.from(value),
});

export const imageryCache = pgTable("imagery_cache", {
  id: uuid().primaryKey().defaultRandom(),
  plotId: uuid().notNull().references(() => plots.id, { onDelete: "cascade" }),
  month: text().notNull(),
  geometryKey: text().notNull(),
  sceneId: text().notNull(),
  capturedAt: text(),
  cloud: doublePrecision(),
  png: bytea(),
  ndvi: bytea(),
  emptyReason: text().$type<"no_scene" | "cloud" | "no_pixels" | "no_data">(),
  checkedAt: timestamp({ withTimezone: true }).notNull(),
  expiresAt: timestamp({ withTimezone: true }).notNull(),
}, (t) => [
  unique("imagery_cache_plot_month_geometry_scene_key").on(t.plotId, t.month, t.geometryKey, t.sceneId),
  index("imagery_cache_month_lookup").on(t.plotId, t.geometryKey, t.month, t.checkedAt),
  check("imagery_cache_image_size", sql`octet_length(${t.png}) < 1000000 and octet_length(${t.ndvi}) <= 262144`),
]);

export const plotVersions = pgTable("plot_versions", {
  ...owned(),
  plotId: uuid().notNull().references(() => plots.id),
  version: integer().notNull(),
  geometry: jsonb().$type<PlotGeometry>().notNull(),
  attributes: jsonb().notNull(),
  reason: text().notNull(),
  changedBy: uuid().references(() => users.id),
}, (t) => [
  index().on(t.organizationId),
  index().on(t.createdBy),
  index().on(t.changedBy),
  unique().on(t.plotId, t.version),
]);

export const cropSeasons = pgTable("crop_seasons", {
  ...owned(),
  code: text().notNull(),
  name: text().notNull(),
  startsOn: date().notNull(),
  endsOn: date().notNull(),
}, (t) => [
  index().on(t.organizationId),
  index().on(t.createdBy),
  unique().on(t.organizationId, t.code),
  check('crop_season_dates', sql`${t.endsOn} >= ${t.startsOn}`),
]);

export const vehicles = pgTable("vehicles", {
  ...owned(),
  code: text().notNull(),
  supplierId: uuid().notNull().references(() => suppliers.id),
  registration: text().notNull(),
}, (t) => [
  index().on(t.organizationId),
  index().on(t.createdBy),
  index().on(t.supplierId),
  unique().on(t.organizationId, t.code),
]);

export const lots = pgTable("lots", {
  ...owned(),
  code: text().notNull(),
  holderId: uuid().notNull().references(() => suppliers.id),
  seasonId: uuid().notNull().references(() => cropSeasons.id),
}, (t) => [
  index().on(t.organizationId),
  index().on(t.createdBy),
  index().on(t.holderId),
  index().on(t.seasonId),
  unique().on(t.organizationId, t.code),
]);

export const transactions = pgTable("transactions", {
  ...owned(),
  code: text().notNull(),
  type: transactionType().notNull(),
  refTransactionId: uuid().references((): AnyPgColumn => transactions.id),
  externalRef: text(),
  documentHash: text().notNull(),
  documentNumber: text(),
  reason: text(),
  duplicateDecision: text(),
  approvedBy: uuid().references(() => users.id),
  weightKg: weight().notNull(),
  moisturePct: numeric({ precision: 5, scale: 2 }),
  supplierId: uuid().notNull().references(() => suppliers.id),
  counterpartyId: uuid().references(() => suppliers.id),
  sourcePlotId: uuid().references(() => plots.id),
  lotId: uuid().references(() => lots.id),
  vehicleId: uuid().references(() => vehicles.id),
  seasonId: uuid().notNull().references(() => cropSeasons.id),
  occurredAt: timestamp({ withTimezone: true }).notNull(),
  status: transactionStatus().notNull().default("ACTIVE"),
}, (t) => [
  index().on(t.organizationId),
  index().on(t.createdBy),
  index().on(t.refTransactionId),
  index().on(t.supplierId),
  index().on(t.counterpartyId),
  index().on(t.sourcePlotId),
  index().on(t.lotId),
  index().on(t.vehicleId),
  index().on(t.seasonId),
  index().on(t.documentHash),
  unique().on(t.organizationId, t.code),
  uniqueIndex('transactions_org_external_ref').on(t.organizationId, t.externalRef).where(sql`${t.externalRef} is not null`),
]);

export const lotTransfers = pgTable("lot_transfers", {
  ...owned(),
  transactionId: uuid().references(() => transactions.id),
  parentLotId: uuid().notNull().references(() => lots.id),
  childLotId: uuid().notNull().references(() => lots.id),
  quantityKg: weight().notNull(),
  kind: lotTransferKind().notNull(),
}, (t) => [
  index().on(t.organizationId),
  index().on(t.createdBy),
  index().on(t.parentLotId),
  index().on(t.transactionId),
  index().on(t.childLotId),
  check('different_transfer_lots', sql`${t.parentLotId} <> ${t.childLotId}`),
]);

export const factoryIntakes = pgTable("factory_intakes", {
  ...owned(),
  transactionId: uuid().notNull().unique().references(() => transactions.id),
  factoryId: uuid().notNull().references(() => suppliers.id),
  lotId: uuid().notNull().references(() => lots.id),
  weightKg: weight().notNull(),
}, (t) => [
  index().on(t.organizationId),
  index().on(t.createdBy),
  index().on(t.factoryId),
  index().on(t.lotId),
]);

export const analysisJobs = pgTable("analysis_jobs", {
  ...owned(),
  plotId: uuid().notNull().references(() => plots.id),
  cutoffDate: date().notNull(),
  adapterMode: adapterMode().notNull(),
  state: jobState().notNull().default("QUEUED"),
  outcome: text(),
  error: text(),
  attempt: integer().notNull().default(0),
  startedAt: timestamp({ withTimezone: true }),
  completedAt: timestamp({ withTimezone: true }),
}, (t) => [
  index().on(t.organizationId),
  index().on(t.createdBy),
  index().on(t.plotId),
  index().on(t.state, t.createdAt),
  uniqueIndex('analysis_jobs_one_active_plot').on(t.plotId).where(sql`${t.state} in ('QUEUED', 'PROCESSING')`),
]);

export const evidenceFiles = pgTable("evidence_files", {
  ...owned(),
  plotId: uuid().notNull().references(() => plots.id),
  filename: text().notNull(),
  contentType: text().notNull().default("image/svg+xml"),
  svg: text().notNull(),
  sourceFile: text().notNull(),
}, (t) => [
  index().on(t.organizationId),
  index().on(t.createdBy),
  index().on(t.plotId),
  unique().on(t.plotId, t.sourceFile),
]);

export const mlAnalysisResults = pgTable("ml_analysis_results", {
  ...owned(),
  plotId: uuid().notNull().references(() => plots.id),
  jobId: uuid().unique().references(() => analysisJobs.id),
  evidenceId: uuid().references(() => evidenceFiles.id),
  district: text(),
  areaRai: weight(),
  purePixels: integer(),
  isSmallPlot: boolean(),
  modAClass: text(),
  modAConf: doublePrecision(),
  modAProbForest: doublePrecision(),
  breakDate: date(),
  dndvi: doublePrecision(),
  dnbr: doublePrecision(),
  dvh: doublePrecision(),
  triggerSensor: text(),
  persistencePassed: boolean(),
  modelStatus: modelStatus(),
  maxYieldQuotaKg: weight(),
  adapterMode: adapterMode().notNull(),
  modelVersion: text().notNull(),
  sourceFile: text(),
  raw: jsonb(),
  analyzedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index().on(t.organizationId),
  index().on(t.createdBy),
  index().on(t.evidenceId),
  index().on(t.plotId, t.analyzedAt),
]);

export const systemSettings = pgTable("system_settings", {
  ...owned(),
  key: text().notNull(),
  version: integer().notNull(),
  value: jsonb().notNull(),
  reason: text().notNull(),
  effectiveAt: timestamp({ withTimezone: true }).notNull(),
}, (t) => [
  index().on(t.organizationId),
  index().on(t.createdBy),
  unique().on(t.organizationId, t.key, t.version),
]);

export const yieldQuotas = pgTable("yield_quotas", {
  ...owned(),
  plotId: uuid().notNull().references(() => plots.id),
  seasonId: uuid().notNull().references(() => cropSeasons.id),
  policyId: uuid().notNull().references(() => systemSettings.id),
  quotaSourcePolicyVersion: integer().notNull(),
  capKg: weight().notNull(),
  approvedQuotaKg: weight().notNull(),
  consumedKg: weight().notNull().default("0"),
}, (t) => [
  index().on(t.organizationId),
  index().on(t.createdBy),
  index().on(t.seasonId),
  index().on(t.policyId),
  unique().on(t.plotId, t.seasonId),
]);

export const stockLedger = pgTable("stock_ledger", {
  ...owned(),
  holderId: uuid().notNull().references(() => suppliers.id),
  lotId: uuid().notNull().references(() => lots.id),
  seasonId: uuid().notNull().references(() => cropSeasons.id),
  transactionId: uuid().references(() => transactions.id),
  approverId: uuid().references(() => users.id),
  movement: ledgerMovement().notNull(),
  quantityKg: weight().notNull(),
  reason: text(),
  occurredAt: timestamp({ withTimezone: true }).notNull(),
}, (t) => [
  index().on(t.organizationId),
  index().on(t.createdBy),
  index().on(t.lotId),
  index().on(t.seasonId),
  index().on(t.transactionId),
  index().on(t.approverId),
  index().on(t.holderId, t.lotId, t.seasonId),
]);

export const ledgerAdjustmentRequests = pgTable("ledger_adjustment_requests", {
  ...owned(),
  lotId: uuid().notNull().references(() => lots.id),
  quantityKg: weight().notNull(),
  reason: text().notNull(),
  occurredAt: timestamp({ withTimezone: true }).notNull(),
  approvedBy: uuid().references(() => users.id),
  entryId: uuid().references(() => stockLedger.id),
}, (t) => [
  index().on(t.organizationId, t.lotId),
  check("different_ledger_adjustment_approver", sql`${t.approvedBy} <> ${t.createdBy}`),
]);

export const anomalyCases = pgTable("anomaly_cases", {
  ...owned(),
  code: text().notNull(),
  type: anomalyType().notNull(),
  severity: severity().notNull(),
  reasonCode: text().notNull(),
  explanationTh: text().notNull(),
  plotId: uuid().references(() => plots.id),
  seasonId: uuid().references(() => cropSeasons.id),
  assigneeId: uuid().references(() => users.id),
  confirmationProposedBy: uuid().references(() => users.id),
  confirmationReason: text(),
  confirmedBy: uuid().references(() => users.id),
  relatedEntities: jsonb().notNull(),
  evidence: jsonb().notNull(),
  detectedAt: timestamp({ withTimezone: true }).notNull(),
  status: caseStatus().notNull().default("NEW"),
  dedupeKey: text().notNull(),
}, (t) => [
  index().on(t.organizationId),
  index().on(t.createdBy),
  index().on(t.plotId),
  index().on(t.seasonId),
  index().on(t.assigneeId),
  unique().on(t.organizationId, t.dedupeKey),
  unique().on(t.organizationId, t.code),
  check("different_case_confirmer", sql`${t.confirmedBy} <> ${t.confirmationProposedBy}`),
]);

export const investigations = pgTable("investigations", {
  ...owned(),
  caseId: uuid().notNull().references(() => anomalyCases.id),
  investigatorId: uuid().references(() => users.id),
  status: investigationState().notNull().default("OPEN"),
  closedAt: timestamp({ withTimezone: true }),
}, (t) => [
  index().on(t.organizationId),
  index().on(t.createdBy),
  index().on(t.caseId),
  index().on(t.investigatorId),
]);

export const fieldVisits = pgTable("field_visits", {
  ...owned(),
  investigationId: uuid().notNull().references(() => investigations.id),
  visitedOn: date().notNull(),
  notes: text().notNull(),
  outcome: visitOutcome().notNull(),
  photoType: text(),
  photo: bytea(),
}, (t) => [
  index().on(t.organizationId, t.investigationId),
  check("field_visit_photo_valid", sql`
    (${t.photo} is null and ${t.photoType} is null)
    or (${t.photo} is not null and ${t.photoType} is not null and ${t.photoType} in ('image/jpeg', 'image/png')
        and octet_length(${t.photo}) between 1 and ${sql.raw(String(uploadLimit))})
  `),
]);

export const caseDecisions = pgTable("case_decisions", {
  ...owned(),
  caseId: uuid().notNull().unique().references(() => anomalyCases.id),
  visitId: uuid().references(() => fieldVisits.id),
  modelResultId: uuid().references(() => mlAnalysisResults.id),
  outcome: visitOutcome().notNull(),
  reason: text(),
  imageryBefore: date(),
  imageryAfter: date(),
  eligibilityBefore: eligibility(),
  confirmedBy: uuid().references(() => users.id),
  closedAt: timestamp({ withTimezone: true }),
}, (t) => [
  index().on(t.organizationId, t.closedAt),
  check("case_decision_has_evidence", sql`${t.visitId} is not null or nullif(btrim(${t.reason}), '') is not null`),
  check("case_decision_different_confirmer", sql`${t.confirmedBy} <> ${t.createdBy}`),
]);

export const investigationNotes = pgTable("investigation_notes", {
  ...owned(),
  investigationId: uuid().notNull().references(() => investigations.id),
  body: text().notNull(),
}, (t) => [
  index().on(t.organizationId),
  index().on(t.createdBy),
  index().on(t.investigationId),
]);

export const attachments = pgTable("attachments", {
  ...owned(),
  investigationId: uuid().notNull().references(() => investigations.id),
  noteId: uuid().references(() => investigationNotes.id),
  filename: text().notNull(),
  contentType: text().notNull(),
  byteSize: integer().notNull(),
  storageKey: text().notNull(),
}, (t) => [
  index().on(t.organizationId),
  index().on(t.createdBy),
  index().on(t.investigationId),
  index().on(t.noteId),
]);

export const reviewDecisions = pgTable("review_decisions", {
  ...owned(),
  plotId: uuid().notNull().references(() => plots.id),
  investigationId: uuid().references(() => investigations.id),
  status: finalStatus().notNull(),
  reason: text().notNull(),
  evidenceRefs: jsonb().notNull(),
  decidedBy: uuid().notNull().references(() => users.id),
  approvedBy: uuid().references(() => users.id),
  approvedAt: timestamp({ withTimezone: true }),
}, (t) => [
  index().on(t.organizationId),
  index().on(t.createdBy),
  index().on(t.investigationId),
  index().on(t.decidedBy),
  index().on(t.approvedBy),
  index().on(t.plotId, t.createdAt),
  check('different_review_approver', sql`${t.approvedBy} <> ${t.decidedBy}`),
]);

export const appeals = pgTable("appeals", {
  ...owned(),
  decisionId: uuid().notNull().references(() => reviewDecisions.id),
  reason: text().notNull(),
  evidenceRefs: jsonb().notNull(),
  status: appealStatus().notNull().default("OPEN"),
}, (t) => [
  index().on(t.organizationId),
  index().on(t.createdBy),
  index().on(t.decisionId),
]);

export const auditLogs = pgTable("audit_logs", {
  id: uuid().primaryKey().defaultRandom(),
  organizationId: uuid().notNull().references(() => organizations.id),
  actorId: uuid().references(() => users.id),
  actorRoles: jsonb().$type<Role[]>().notNull(),
  action: text().notNull(),
  entity: text().notNull(),
  entityId: uuid().notNull(),
  before: jsonb(),
  after: jsonb(),
  ipHash: text(),
  at: timestamp({ withTimezone: true }).notNull().defaultNow(),
  provenance: provenance().notNull(),
}, (t) => [
  index().on(t.actorId),
  index().on(t.organizationId, t.at),
  index().on(t.entity, t.entityId),
]);

export const importJobs = pgTable("import_jobs", {
  ...owned(),
  kind: text().notNull(),
  state: jobState().notNull().default("QUEUED"),
  sourceFile: text().notNull(),
  summary: jsonb(),
}, (t) => [
  index().on(t.organizationId),
  index().on(t.createdBy),
]);

export const validationRuns = pgTable("validation_runs", {
  ...owned(),
  gitSha: text().notNull(),
  dataset: text().notNull(),
  rngSeed: integer(),
  batchId: uuid(),
  metrics: jsonb().notNull(),
}, (t) => [
  index().on(t.organizationId),
  index().on(t.organizationId, t.batchId, t.rngSeed),
  index().on(t.createdBy),
]);

export const groundTruthLabels = pgTable("ground_truth_labels", {
  ...owned(),
  code: text().notNull(),
  type: labelType().notNull(),
  plotId: uuid().references(() => plots.id),
  transactionId: uuid().references(() => transactions.id),
  seasonId: uuid().references(() => cropSeasons.id),
  expected: jsonb().notNull(),
}, (t) => [
  index().on(t.organizationId),
  index().on(t.createdBy),
  index().on(t.plotId),
  index().on(t.transactionId),
  index().on(t.seasonId),
  unique().on(t.organizationId, t.code),
  check('truth_provenance', sql`(${t.type} = 'ML_REFERENCE' and ${t.provenance} = 'FORESTIX_TRAIN') or (${t.type} <> 'ML_REFERENCE' and ${t.provenance} = 'SYNTHETIC')`),
]);

export const riskAssessments = pgTable("risk_assessments", {
  ...owned(),
  plotId: uuid().notNull().references(() => plots.id),
  seasonId: uuid().references(() => cropSeasons.id),
  level: riskLevel().notNull(),
  score: integer().notNull(),
  reasons: jsonb().$type<{ code: string; points: number; message_th: string; evidence_ref: string }[]>().notNull(),
  rulesVersion: integer().notNull(),
  analyzedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index().on(t.organizationId),
  index().on(t.createdBy),
  index().on(t.seasonId),
  index().on(t.plotId, t.analyzedAt),
]);
