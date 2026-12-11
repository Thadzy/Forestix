import { getTableName, sql } from "drizzle-orm";
import {
  boolean, check, customType, date, doublePrecision, foreignKey, index, integer, jsonb, numeric,
  pgEnum, pgTable, text, timestamp, unique, uniqueIndex, uuid, type AnyPgColumn, type ForeignKeyBuilder,
} from "drizzle-orm/pg-core";
import {
  adapterModes, anomalyTypes, caseTypes, jobStates, modelStatuses, roleCodes, type PlotGeometry, type Role,
} from "../../shared/domain";
import { visitOutcomes } from "../../shared/review";
import { uploadLimit } from "../../shared/operations";
import { landDocumentStatuses, landDocumentTypes } from "../../shared/land-documents";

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
export const landDocumentType = pgEnum("land_document_type", landDocumentTypes);
export const landDocumentStatus = pgEnum("land_document_status", landDocumentStatuses);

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
    createdBy: uuid(),
    provenance: provenance().notNull(),
  };
}

function createdByFk(table: { createdBy: AnyPgColumn; organizationId: AnyPgColumn }): ForeignKeyBuilder {
  return foreignKey({
    name: getTableName(table.createdBy.table) + "_created_by_org_fk",
    columns: [table.createdBy, table.organizationId],
    foreignColumns: [users.id, users.organizationId],
  });
}

export const users = pgTable("users", {
  ...owned(),
  email: text().notNull().unique(),
  name: text().notNull(),
  passwordHash: text().notNull(),
  supplierId: uuid(),
  farmerId: uuid(),
  active: boolean().notNull().default(true),
}, (t) => [
  createdByFk(t),
  foreignKey({ name: "users_supplier_id_org_fk", columns: [t.supplierId, t.organizationId],
    foreignColumns: [suppliers.id, suppliers.organizationId] }),
  foreignKey({ name: "users_farmer_id_org_fk", columns: [t.farmerId, t.organizationId],
    foreignColumns: [farmers.id, farmers.organizationId] }),
  unique("users_id_organization_id_key").on(t.id, t.organizationId),
  index().on(t.organizationId),
  index().on(t.createdBy),
  index().on(t.supplierId),
  index().on(t.farmerId, t.organizationId),
]);

export const userRoles = pgTable("user_roles", {
  ...owned(),
  userId: uuid().notNull(),
  role: roleCode().notNull().references(() => roles.code),
}, (t) => [
  createdByFk(t),
  foreignKey({ name: "user_roles_user_id_org_fk", columns: [t.userId, t.organizationId],
    foreignColumns: [users.id, users.organizationId] }),
  index().on(t.organizationId),
  index().on(t.createdBy),
  index().on(t.userId),
  index().on(t.role),
  unique().on(t.userId, t.role),
]);

export const sessions = pgTable("sessions", {
  ...owned(),
  userId: uuid().notNull(),
  tokenHash: text().notNull().unique(),
  expiresAt: timestamp({ withTimezone: true }).notNull(),
  revokedAt: timestamp({ withTimezone: true }),
}, (t) => [
  createdByFk(t),
  foreignKey({ name: "sessions_user_id_org_fk", columns: [t.userId, t.organizationId],
    foreignColumns: [users.id, users.organizationId] }),
  index().on(t.organizationId),
  index().on(t.createdBy),
  index().on(t.userId),
  index().on(t.expiresAt),
]);

export const rateLimitBuckets = pgTable("rate_limit_buckets", {
  key: text().primaryKey(),
  expiresAt: timestamp({ withTimezone: true, precision: 3 }).notNull(),
  count: integer().notNull(),
}, (t) => [
  index().on(t.expiresAt),
]);

export const suppliers = pgTable("suppliers", {
  ...owned(),
  code: text().notNull(),
  name: text().notNull(),
  type: supplierType().notNull(),
  parentSupplierId: uuid(),
}, (t) => [
  createdByFk(t),
  foreignKey({ name: "suppliers_parent_supplier_id_org_fk", columns: [t.parentSupplierId, t.organizationId],
    foreignColumns: [t.id, t.organizationId] }),
  unique("suppliers_id_organization_id_key").on(t.id, t.organizationId),
  index().on(t.organizationId),
  index().on(t.createdBy),
  index().on(t.parentSupplierId),
  unique().on(t.organizationId, t.code),
]);

export const farmers = pgTable("farmers", {
  ...owned(),
  code: text().notNull(),
  name: text().notNull(),
  supplierId: uuid(),
  phone: text(),
}, (t) => [
  createdByFk(t),
  foreignKey({ name: "farmers_supplier_id_org_fk", columns: [t.supplierId, t.organizationId],
    foreignColumns: [suppliers.id, suppliers.organizationId] }),
  unique("farmers_id_organization_id_key").on(t.id, t.organizationId),
  index().on(t.organizationId),
  index().on(t.createdBy),
  index().on(t.supplierId),
  unique().on(t.organizationId, t.code),
]);

export const plots = pgTable("plots", {
  ...owned(),
  code: text().notNull(),
  forestixRef: text(),
  farmerId: uuid().notNull(),
  district: text().notNull(),
  areaRai: weight().notNull(),
  geometry: jsonb().$type<PlotGeometry>().notNull(),
  minLng: numeric({ precision: 11, scale: 8 }).notNull(),
  minLat: numeric({ precision: 11, scale: 8 }).notNull(),
  maxLng: numeric({ precision: 11, scale: 8 }).notNull(),
  maxLat: numeric({ precision: 11, scale: 8 }).notNull(),
  finalVerifiedStatus: finalStatus().notNull().default("PENDING"),
  procurementEligibility: eligibility().notNull().default("PENDING_REVIEW"),
  // Eligibility from field review alone; procurementEligibility also requires a verified land document.
  reviewEligibility: eligibility().notNull().default("PENDING_REVIEW"),
  investigationStatus: investigationState().notNull().default("NONE"),
}, (t) => [
  createdByFk(t),
  foreignKey({ name: "plots_farmer_id_org_fk", columns: [t.farmerId, t.organizationId],
    foreignColumns: [farmers.id, farmers.organizationId] }),
  unique("plots_id_organization_id_key").on(t.id, t.organizationId),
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

export const landDocuments = pgTable("land_documents", {
  ...owned(),
  plotId: uuid().notNull(),
  docType: landDocumentType().notNull(),
  docNumber: text().notNull(),
  bytes: bytea().notNull(),
  contentType: text().notNull(),
  byteSize: integer().notNull(),
  filename: text().notNull(),
  status: landDocumentStatus().notNull().default("PENDING"),
  reviewedBy: uuid(),
  reviewedAt: timestamp({ withTimezone: true }),
  reviewNote: text(),
  createdBy: uuid().notNull(),
}, (t) => [
  createdByFk(t),
  foreignKey({ name: "land_documents_plot_id_org_fk", columns: [t.plotId, t.organizationId],
    foreignColumns: [plots.id, plots.organizationId] }),
  foreignKey({ name: "land_documents_reviewed_by_org_fk", columns: [t.reviewedBy, t.organizationId],
    foreignColumns: [users.id, users.organizationId] }),
  index().on(t.organizationId, t.plotId, t.createdAt),
  check("land_documents_byte_size", sql`${t.byteSize} between 1 and ${sql.raw(String(uploadLimit))} and ${t.byteSize} = octet_length(${t.bytes})`),
  check("land_documents_content_type", sql`${t.contentType} in ('application/pdf', 'image/jpeg', 'image/png')`),
  check("land_documents_review_fields", sql`(${t.status} = 'PENDING' and ${t.reviewedBy} is null and ${t.reviewedAt} is null and ${t.reviewNote} is null)
    or (${t.status} <> 'PENDING' and ${t.reviewedBy} is not null and ${t.reviewedAt} is not null
      and (${t.status} <> 'REJECTED' or (${t.reviewNote} is not null and btrim(${t.reviewNote}) <> '')))`),
]);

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
  plotId: uuid().notNull(),
  version: integer().notNull(),
  geometry: jsonb().$type<PlotGeometry>().notNull(),
  attributes: jsonb().notNull(),
  reason: text().notNull(),
  changedBy: uuid(),
}, (t) => [
  foreignKey({ name: "plot_versions_changed_by_org_fk", columns: [t.changedBy, t.organizationId],
    foreignColumns: [users.id, users.organizationId] }),
  createdByFk(t),
  foreignKey({ name: "plot_versions_plot_id_org_fk", columns: [t.plotId, t.organizationId],
    foreignColumns: [plots.id, plots.organizationId] }),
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
  createdByFk(t),
  unique("crop_seasons_id_organization_id_key").on(t.id, t.organizationId),
  index().on(t.organizationId),
  index().on(t.createdBy),
  unique().on(t.organizationId, t.code),
  check('crop_season_dates', sql`${t.endsOn} >= ${t.startsOn}`),
]);

export const vehicles = pgTable("vehicles", {
  ...owned(),
  code: text().notNull(),
  supplierId: uuid().notNull(),
  registration: text().notNull(),
}, (t) => [
  createdByFk(t),
  foreignKey({ name: "vehicles_supplier_id_org_fk", columns: [t.supplierId, t.organizationId],
    foreignColumns: [suppliers.id, suppliers.organizationId] }),
  unique("vehicles_id_organization_id_key").on(t.id, t.organizationId),
  index().on(t.organizationId),
  index().on(t.createdBy),
  index().on(t.supplierId),
  unique().on(t.organizationId, t.code),
]);

export const lots = pgTable("lots", {
  ...owned(),
  code: text().notNull(),
  holderId: uuid().notNull(),
  seasonId: uuid().notNull(),
}, (t) => [
  createdByFk(t),
  foreignKey({ name: "lots_holder_id_org_fk", columns: [t.holderId, t.organizationId],
    foreignColumns: [suppliers.id, suppliers.organizationId] }),
  foreignKey({ name: "lots_season_id_org_fk", columns: [t.seasonId, t.organizationId],
    foreignColumns: [cropSeasons.id, cropSeasons.organizationId] }),
  unique("lots_id_organization_id_key").on(t.id, t.organizationId),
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
  refTransactionId: uuid(),
  externalRef: text(),
  documentHash: text().notNull(),
  documentNumber: text(),
  reason: text(),
  duplicateDecision: text(),
  approvedBy: uuid(),
  weightKg: weight().notNull(),
  moisturePct: numeric({ precision: 5, scale: 2 }),
  supplierId: uuid().notNull(),
  counterpartyId: uuid(),
  sourcePlotId: uuid(),
  lotId: uuid(),
  vehicleId: uuid(),
  seasonId: uuid().notNull(),
  occurredAt: timestamp({ withTimezone: true }).notNull(),
  status: transactionStatus().notNull().default("ACTIVE"),
}, (t) => [
  foreignKey({ name: "transactions_approved_by_org_fk", columns: [t.approvedBy, t.organizationId],
    foreignColumns: [users.id, users.organizationId] }),
  foreignKey({ name: "transactions_counterparty_id_org_fk", columns: [t.counterpartyId, t.organizationId],
    foreignColumns: [suppliers.id, suppliers.organizationId] }),
  createdByFk(t),
  foreignKey({ name: "transactions_lot_id_org_fk", columns: [t.lotId, t.organizationId],
    foreignColumns: [lots.id, lots.organizationId] }),
  foreignKey({ name: "transactions_ref_transaction_id_org_fk", columns: [t.refTransactionId, t.organizationId],
    foreignColumns: [t.id, t.organizationId] }),
  foreignKey({ name: "transactions_season_id_org_fk", columns: [t.seasonId, t.organizationId],
    foreignColumns: [cropSeasons.id, cropSeasons.organizationId] }),
  foreignKey({ name: "transactions_source_plot_id_org_fk", columns: [t.sourcePlotId, t.organizationId],
    foreignColumns: [plots.id, plots.organizationId] }),
  foreignKey({ name: "transactions_supplier_id_org_fk", columns: [t.supplierId, t.organizationId],
    foreignColumns: [suppliers.id, suppliers.organizationId] }),
  foreignKey({ name: "transactions_vehicle_id_org_fk", columns: [t.vehicleId, t.organizationId],
    foreignColumns: [vehicles.id, vehicles.organizationId] }),
  unique("transactions_id_organization_id_key").on(t.id, t.organizationId),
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
  transactionId: uuid(),
  parentLotId: uuid().notNull(),
  childLotId: uuid().notNull(),
  quantityKg: weight().notNull(),
  kind: lotTransferKind().notNull(),
}, (t) => [
  foreignKey({ name: "lot_transfers_child_lot_id_org_fk", columns: [t.childLotId, t.organizationId],
    foreignColumns: [lots.id, lots.organizationId] }),
  createdByFk(t),
  foreignKey({ name: "lot_transfers_parent_lot_id_org_fk", columns: [t.parentLotId, t.organizationId],
    foreignColumns: [lots.id, lots.organizationId] }),
  foreignKey({ name: "lot_transfers_transaction_id_org_fk", columns: [t.transactionId, t.organizationId],
    foreignColumns: [transactions.id, transactions.organizationId] }),
  index().on(t.organizationId),
  index().on(t.createdBy),
  index().on(t.parentLotId),
  index().on(t.transactionId),
  index().on(t.childLotId),
  check('different_transfer_lots', sql`${t.parentLotId} <> ${t.childLotId}`),
]);

export const factoryIntakes = pgTable("factory_intakes", {
  ...owned(),
  transactionId: uuid().notNull().unique(),
  factoryId: uuid().notNull(),
  lotId: uuid().notNull(),
  weightKg: weight().notNull(),
}, (t) => [
  createdByFk(t),
  foreignKey({ name: "factory_intakes_factory_id_org_fk", columns: [t.factoryId, t.organizationId],
    foreignColumns: [suppliers.id, suppliers.organizationId] }),
  foreignKey({ name: "factory_intakes_lot_id_org_fk", columns: [t.lotId, t.organizationId],
    foreignColumns: [lots.id, lots.organizationId] }),
  foreignKey({ name: "factory_intakes_transaction_id_org_fk", columns: [t.transactionId, t.organizationId],
    foreignColumns: [transactions.id, transactions.organizationId] }),
  index().on(t.organizationId),
  index().on(t.createdBy),
  index().on(t.factoryId),
  index().on(t.lotId),
]);

export const analysisJobs = pgTable("analysis_jobs", {
  ...owned(),
  plotId: uuid().notNull(),
  cutoffDate: date().notNull(),
  adapterMode: adapterMode().notNull(),
  state: jobState().notNull().default("QUEUED"),
  outcome: text(),
  error: text(),
  attempt: integer().notNull().default(0),
  startedAt: timestamp({ withTimezone: true }),
  completedAt: timestamp({ withTimezone: true }),
}, (t) => [
  createdByFk(t),
  foreignKey({ name: "analysis_jobs_plot_id_org_fk", columns: [t.plotId, t.organizationId],
    foreignColumns: [plots.id, plots.organizationId] }),
  unique("analysis_jobs_id_organization_id_key").on(t.id, t.organizationId),
  index().on(t.organizationId),
  index().on(t.createdBy),
  index().on(t.plotId),
  index().on(t.state, t.createdAt),
  uniqueIndex('analysis_jobs_one_active_plot').on(t.plotId).where(sql`${t.state} in ('QUEUED', 'PROCESSING')`),
]);

export const evidenceFiles = pgTable("evidence_files", {
  ...owned(),
  plotId: uuid().notNull(),
  filename: text().notNull(),
  contentType: text().notNull().default("image/svg+xml"),
  svg: text().notNull(),
  sourceFile: text().notNull(),
}, (t) => [
  createdByFk(t),
  foreignKey({ name: "evidence_files_plot_id_org_fk", columns: [t.plotId, t.organizationId],
    foreignColumns: [plots.id, plots.organizationId] }),
  unique("evidence_files_id_organization_id_key").on(t.id, t.organizationId),
  index().on(t.organizationId),
  index().on(t.createdBy),
  index().on(t.plotId),
  unique().on(t.plotId, t.sourceFile),
]);

export const mlAnalysisResults = pgTable("ml_analysis_results", {
  ...owned(),
  plotId: uuid().notNull(),
  jobId: uuid().unique(),
  evidenceId: uuid(),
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
  createdByFk(t),
  foreignKey({ name: "ml_analysis_results_evidence_id_org_fk", columns: [t.evidenceId, t.organizationId],
    foreignColumns: [evidenceFiles.id, evidenceFiles.organizationId] }),
  foreignKey({ name: "ml_analysis_results_job_id_org_fk", columns: [t.jobId, t.organizationId],
    foreignColumns: [analysisJobs.id, analysisJobs.organizationId] }),
  foreignKey({ name: "ml_analysis_results_plot_id_org_fk", columns: [t.plotId, t.organizationId],
    foreignColumns: [plots.id, plots.organizationId] }),
  unique("ml_analysis_results_id_organization_id_key").on(t.id, t.organizationId),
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
  createdByFk(t),
  unique("system_settings_id_organization_id_key").on(t.id, t.organizationId),
  index().on(t.organizationId),
  index().on(t.createdBy),
  unique().on(t.organizationId, t.key, t.version),
]);

export const yieldQuotas = pgTable("yield_quotas", {
  ...owned(),
  plotId: uuid().notNull(),
  seasonId: uuid().notNull(),
  policyId: uuid().notNull(),
  quotaSourcePolicyVersion: integer().notNull(),
  capKg: weight().notNull(),
  approvedQuotaKg: weight().notNull(),
  consumedKg: weight().notNull().default("0"),
}, (t) => [
  createdByFk(t),
  foreignKey({ name: "yield_quotas_plot_id_org_fk", columns: [t.plotId, t.organizationId],
    foreignColumns: [plots.id, plots.organizationId] }),
  foreignKey({ name: "yield_quotas_policy_id_org_fk", columns: [t.policyId, t.organizationId],
    foreignColumns: [systemSettings.id, systemSettings.organizationId] }),
  foreignKey({ name: "yield_quotas_season_id_org_fk", columns: [t.seasonId, t.organizationId],
    foreignColumns: [cropSeasons.id, cropSeasons.organizationId] }),
  index().on(t.organizationId),
  index().on(t.createdBy),
  index().on(t.seasonId),
  index().on(t.policyId),
  unique().on(t.plotId, t.seasonId),
]);

export const stockLedger = pgTable("stock_ledger", {
  ...owned(),
  holderId: uuid().notNull(),
  lotId: uuid().notNull(),
  seasonId: uuid().notNull(),
  transactionId: uuid(),
  approverId: uuid(),
  movement: ledgerMovement().notNull(),
  quantityKg: weight().notNull(),
  reason: text(),
  occurredAt: timestamp({ withTimezone: true }).notNull(),
}, (t) => [
  foreignKey({ name: "stock_ledger_approver_id_org_fk", columns: [t.approverId, t.organizationId],
    foreignColumns: [users.id, users.organizationId] }),
  createdByFk(t),
  foreignKey({ name: "stock_ledger_holder_id_org_fk", columns: [t.holderId, t.organizationId],
    foreignColumns: [suppliers.id, suppliers.organizationId] }),
  foreignKey({ name: "stock_ledger_lot_id_org_fk", columns: [t.lotId, t.organizationId],
    foreignColumns: [lots.id, lots.organizationId] }),
  foreignKey({ name: "stock_ledger_season_id_org_fk", columns: [t.seasonId, t.organizationId],
    foreignColumns: [cropSeasons.id, cropSeasons.organizationId] }),
  foreignKey({ name: "stock_ledger_transaction_id_org_fk", columns: [t.transactionId, t.organizationId],
    foreignColumns: [transactions.id, transactions.organizationId] }),
  unique("stock_ledger_id_organization_id_key").on(t.id, t.organizationId),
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
  lotId: uuid().notNull(),
  quantityKg: weight().notNull(),
  reason: text().notNull(),
  occurredAt: timestamp({ withTimezone: true }).notNull(),
  approvedBy: uuid(),
  entryId: uuid(),
}, (t) => [
  foreignKey({ name: "ledger_adjustment_requests_approved_by_org_fk", columns: [t.approvedBy, t.organizationId],
    foreignColumns: [users.id, users.organizationId] }),
  createdByFk(t),
  foreignKey({ name: "ledger_adjustment_requests_entry_id_org_fk", columns: [t.entryId, t.organizationId],
    foreignColumns: [stockLedger.id, stockLedger.organizationId] }),
  foreignKey({ name: "ledger_adjustment_requests_lot_id_org_fk", columns: [t.lotId, t.organizationId],
    foreignColumns: [lots.id, lots.organizationId] }),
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
  plotId: uuid(),
  seasonId: uuid(),
  assigneeId: uuid(),
  confirmationProposedBy: uuid(),
  confirmationReason: text(),
  confirmedBy: uuid(),
  relatedEntities: jsonb().notNull(),
  evidence: jsonb().notNull(),
  detectedAt: timestamp({ withTimezone: true }).notNull(),
  status: caseStatus().notNull().default("NEW"),
  dedupeKey: text().notNull(),
}, (t) => [
  foreignKey({ name: "anomaly_cases_assignee_id_org_fk", columns: [t.assigneeId, t.organizationId],
    foreignColumns: [users.id, users.organizationId] }),
  foreignKey({ name: "anomaly_cases_confirmation_proposed_by_org_fk", columns: [t.confirmationProposedBy, t.organizationId],
    foreignColumns: [users.id, users.organizationId] }),
  foreignKey({ name: "anomaly_cases_confirmed_by_org_fk", columns: [t.confirmedBy, t.organizationId],
    foreignColumns: [users.id, users.organizationId] }),
  createdByFk(t),
  foreignKey({ name: "anomaly_cases_plot_id_org_fk", columns: [t.plotId, t.organizationId],
    foreignColumns: [plots.id, plots.organizationId] }),
  foreignKey({ name: "anomaly_cases_season_id_org_fk", columns: [t.seasonId, t.organizationId],
    foreignColumns: [cropSeasons.id, cropSeasons.organizationId] }),
  unique("anomaly_cases_id_organization_id_key").on(t.id, t.organizationId),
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
  caseId: uuid().notNull(),
  investigatorId: uuid(),
  status: investigationState().notNull().default("OPEN"),
  closedAt: timestamp({ withTimezone: true }),
}, (t) => [
  foreignKey({ name: "investigations_case_id_org_fk", columns: [t.caseId, t.organizationId],
    foreignColumns: [anomalyCases.id, anomalyCases.organizationId] }),
  createdByFk(t),
  foreignKey({ name: "investigations_investigator_id_org_fk", columns: [t.investigatorId, t.organizationId],
    foreignColumns: [users.id, users.organizationId] }),
  unique("investigations_id_organization_id_key").on(t.id, t.organizationId),
  index().on(t.organizationId),
  index().on(t.createdBy),
  index().on(t.caseId),
  index().on(t.investigatorId),
]);

export const fieldVisits = pgTable("field_visits", {
  ...owned(),
  investigationId: uuid().notNull(),
  visitedOn: date().notNull(),
  notes: text().notNull(),
  outcome: visitOutcome().notNull(),
  photoType: text(),
  photo: bytea(),
}, (t) => [
  createdByFk(t),
  foreignKey({ name: "field_visits_investigation_id_org_fk", columns: [t.investigationId, t.organizationId],
    foreignColumns: [investigations.id, investigations.organizationId] }),
  unique("field_visits_id_organization_id_key").on(t.id, t.organizationId),
  index().on(t.organizationId, t.investigationId),
  check("field_visit_photo_valid", sql`
    (${t.photo} is null and ${t.photoType} is null)
    or (${t.photo} is not null and ${t.photoType} is not null and ${t.photoType} in ('image/jpeg', 'image/png')
        and octet_length(${t.photo}) between 1 and ${sql.raw(String(uploadLimit))})
  `),
]);

export const caseDecisions = pgTable("case_decisions", {
  ...owned(),
  caseId: uuid().notNull().unique(),
  visitId: uuid(),
  modelResultId: uuid(),
  outcome: visitOutcome().notNull(),
  reason: text(),
  imageryBefore: date(),
  imageryAfter: date(),
  eligibilityBefore: eligibility(),
  confirmedBy: uuid(),
  closedAt: timestamp({ withTimezone: true }),
}, (t) => [
  foreignKey({ name: "case_decisions_case_id_org_fk", columns: [t.caseId, t.organizationId],
    foreignColumns: [anomalyCases.id, anomalyCases.organizationId] }),
  foreignKey({ name: "case_decisions_confirmed_by_org_fk", columns: [t.confirmedBy, t.organizationId],
    foreignColumns: [users.id, users.organizationId] }),
  createdByFk(t),
  foreignKey({ name: "case_decisions_model_result_id_org_fk", columns: [t.modelResultId, t.organizationId],
    foreignColumns: [mlAnalysisResults.id, mlAnalysisResults.organizationId] }),
  foreignKey({ name: "case_decisions_visit_id_org_fk", columns: [t.visitId, t.organizationId],
    foreignColumns: [fieldVisits.id, fieldVisits.organizationId] }),
  index().on(t.organizationId, t.closedAt),
  check("case_decision_has_evidence", sql`${t.visitId} is not null or nullif(btrim(${t.reason}), '') is not null`),
  check("case_decision_different_confirmer", sql`${t.confirmedBy} <> ${t.createdBy}`),
]);

export const investigationNotes = pgTable("investigation_notes", {
  ...owned(),
  investigationId: uuid().notNull(),
  body: text().notNull(),
}, (t) => [
  createdByFk(t),
  foreignKey({ name: "investigation_notes_investigation_id_org_fk", columns: [t.investigationId, t.organizationId],
    foreignColumns: [investigations.id, investigations.organizationId] }),
  unique("investigation_notes_id_organization_id_key").on(t.id, t.organizationId),
  index().on(t.organizationId),
  index().on(t.createdBy),
  index().on(t.investigationId),
]);

export const attachments = pgTable("attachments", {
  ...owned(),
  investigationId: uuid().notNull(),
  noteId: uuid(),
  filename: text().notNull(),
  contentType: text().notNull(),
  byteSize: integer().notNull(),
  storageKey: text().notNull(),
}, (t) => [
  createdByFk(t),
  foreignKey({ name: "attachments_investigation_id_org_fk", columns: [t.investigationId, t.organizationId],
    foreignColumns: [investigations.id, investigations.organizationId] }),
  foreignKey({ name: "attachments_note_id_org_fk", columns: [t.noteId, t.organizationId],
    foreignColumns: [investigationNotes.id, investigationNotes.organizationId] }),
  index().on(t.organizationId),
  index().on(t.createdBy),
  index().on(t.investigationId),
  index().on(t.noteId),
]);

export const reviewDecisions = pgTable("review_decisions", {
  ...owned(),
  plotId: uuid().notNull(),
  investigationId: uuid(),
  status: finalStatus().notNull(),
  reason: text().notNull(),
  evidenceRefs: jsonb().notNull(),
  decidedBy: uuid().notNull(),
  approvedBy: uuid(),
  approvedAt: timestamp({ withTimezone: true }),
}, (t) => [
  foreignKey({ name: "review_decisions_approved_by_org_fk", columns: [t.approvedBy, t.organizationId],
    foreignColumns: [users.id, users.organizationId] }),
  createdByFk(t),
  foreignKey({ name: "review_decisions_decided_by_org_fk", columns: [t.decidedBy, t.organizationId],
    foreignColumns: [users.id, users.organizationId] }),
  foreignKey({ name: "review_decisions_investigation_id_org_fk", columns: [t.investigationId, t.organizationId],
    foreignColumns: [investigations.id, investigations.organizationId] }),
  foreignKey({ name: "review_decisions_plot_id_org_fk", columns: [t.plotId, t.organizationId],
    foreignColumns: [plots.id, plots.organizationId] }),
  unique("review_decisions_id_organization_id_key").on(t.id, t.organizationId),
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
  decisionId: uuid().notNull(),
  reason: text().notNull(),
  evidenceRefs: jsonb().notNull(),
  status: appealStatus().notNull().default("OPEN"),
}, (t) => [
  createdByFk(t),
  foreignKey({ name: "appeals_decision_id_org_fk", columns: [t.decisionId, t.organizationId],
    foreignColumns: [reviewDecisions.id, reviewDecisions.organizationId] }),
  index().on(t.organizationId),
  index().on(t.createdBy),
  index().on(t.decisionId),
]);

export const auditLogs = pgTable("audit_logs", {
  id: uuid().primaryKey().defaultRandom(),
  organizationId: uuid().notNull().references(() => organizations.id),
  actorId: uuid(),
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
  foreignKey({ name: "audit_logs_actor_id_org_fk", columns: [t.actorId, t.organizationId],
    foreignColumns: [users.id, users.organizationId] }),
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
  createdByFk(t),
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
  createdByFk(t),
  index().on(t.organizationId),
  index().on(t.organizationId, t.batchId, t.rngSeed),
  index().on(t.createdBy),
]);

export const groundTruthLabels = pgTable("ground_truth_labels", {
  ...owned(),
  code: text().notNull(),
  type: labelType().notNull(),
  plotId: uuid(),
  transactionId: uuid(),
  seasonId: uuid(),
  expected: jsonb().notNull(),
}, (t) => [
  createdByFk(t),
  foreignKey({ name: "ground_truth_labels_plot_id_org_fk", columns: [t.plotId, t.organizationId],
    foreignColumns: [plots.id, plots.organizationId] }),
  foreignKey({ name: "ground_truth_labels_season_id_org_fk", columns: [t.seasonId, t.organizationId],
    foreignColumns: [cropSeasons.id, cropSeasons.organizationId] }),
  foreignKey({ name: "ground_truth_labels_transaction_id_org_fk", columns: [t.transactionId, t.organizationId],
    foreignColumns: [transactions.id, transactions.organizationId] }),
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
  plotId: uuid().notNull(),
  seasonId: uuid(),
  level: riskLevel().notNull(),
  score: integer().notNull(),
  reasons: jsonb().$type<{ code: string; points: number; message_th: string; evidence_ref: string }[]>().notNull(),
  rulesVersion: integer().notNull(),
  analyzedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  createdByFk(t),
  foreignKey({ name: "risk_assessments_plot_id_org_fk", columns: [t.plotId, t.organizationId],
    foreignColumns: [plots.id, plots.organizationId] }),
  foreignKey({ name: "risk_assessments_season_id_org_fk", columns: [t.seasonId, t.organizationId],
    foreignColumns: [cropSeasons.id, cropSeasons.organizationId] }),
  index().on(t.organizationId),
  index().on(t.createdBy),
  index().on(t.seasonId),
  index().on(t.plotId, t.analyzedAt),
]);
