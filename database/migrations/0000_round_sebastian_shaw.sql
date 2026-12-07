CREATE TYPE "public"."adapter_mode" AS ENUM('MOCK', 'OFFLINE', 'LIVE');--> statement-breakpoint
CREATE TYPE "public"."anomaly_type" AS ENUM('DEFORESTATION_RISK', 'POLYGON_OVERLAP', 'YIELD_MISMATCH', 'DUPLICATE_TRANSACTION', 'MASS_BALANCE_VIOLATION', 'MISSING_TRACEABILITY', 'INSUFFICIENT_DATA', 'IDENTITY_GPS_ANOMALY');--> statement-breakpoint
CREATE TYPE "public"."appeal_status" AS ENUM('OPEN', 'IN_REVIEW', 'DECIDED', 'CLOSED');--> statement-breakpoint
CREATE TYPE "public"."case_status" AS ENUM('NEW', 'TRIAGED', 'IN_INVESTIGATION', 'RESOLVED_FALSE_POSITIVE', 'RESOLVED_CONFIRMED', 'CLOSED');--> statement-breakpoint
CREATE TYPE "public"."procurement_eligibility" AS ENUM('ELIGIBLE', 'NOT_ELIGIBLE', 'PENDING_REVIEW', 'SUSPENDED');--> statement-breakpoint
CREATE TYPE "public"."final_status" AS ENUM('VERIFIED_OK', 'NOT_ELIGIBLE', 'INSUFFICIENT_DATA', 'PENDING');--> statement-breakpoint
CREATE TYPE "public"."investigation_state" AS ENUM('NONE', 'OPEN', 'IN_REVIEW', 'WAITING_INFO', 'FIELD_VISIT', 'DECIDED', 'APPEALED', 'CLOSED');--> statement-breakpoint
CREATE TYPE "public"."job_state" AS ENUM('QUEUED', 'PROCESSING', 'COMPLETED', 'FAILED', 'CANCELLED');--> statement-breakpoint
CREATE TYPE "public"."label_type" AS ENUM('ML_REFERENCE', 'DEFORESTATION_RISK', 'POLYGON_OVERLAP', 'YIELD_MISMATCH', 'DUPLICATE_TRANSACTION', 'MASS_BALANCE_VIOLATION', 'MISSING_TRACEABILITY', 'INSUFFICIENT_DATA', 'IDENTITY_GPS_ANOMALY');--> statement-breakpoint
CREATE TYPE "public"."ledger_movement" AS ENUM('OPENING', 'IN', 'OUT', 'LOSS', 'ADJUSTMENT');--> statement-breakpoint
CREATE TYPE "public"."lot_transfer_kind" AS ENUM('MERGE', 'SPLIT', 'MOVE');--> statement-breakpoint
CREATE TYPE "public"."model_status" AS ENUM('GREEN', 'AMBER', 'RED');--> statement-breakpoint
CREATE TYPE "public"."provenance" AS ENUM('FORESTIX_TRAIN', 'SYNTHETIC', 'MOCK', 'USER');--> statement-breakpoint
CREATE TYPE "public"."risk_level" AS ENUM('LOW', 'MEDIUM', 'HIGH', 'INSUFFICIENT_DATA');--> statement-breakpoint
CREATE TYPE "public"."role_code" AS ENUM('ADMIN', 'COMPLIANCE_OFFICER', 'REVIEWER', 'FACTORY', 'AGGREGATOR', 'COLLECTOR', 'VIEWER');--> statement-breakpoint
CREATE TYPE "public"."severity" AS ENUM('LOW', 'MEDIUM', 'HIGH', 'CRITICAL');--> statement-breakpoint
CREATE TYPE "public"."supplier_type" AS ENUM('COLLECTOR', 'AGGREGATOR', 'SILO', 'TRANSPORTER', 'FACTORY');--> statement-breakpoint
CREATE TYPE "public"."transaction_status" AS ENUM('ACTIVE', 'CANCELLED', 'SUSPECTED_DUPLICATE', 'REJECTED');--> statement-breakpoint
CREATE TYPE "public"."transaction_type" AS ENUM('PURCHASE', 'TRANSFER', 'INTAKE', 'CANCELLATION', 'RETURN', 'ADJUSTMENT');--> statement-breakpoint
CREATE TABLE "analysis_jobs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"provenance" "provenance" NOT NULL,
	"plot_id" uuid NOT NULL,
	"cutoff_date" date NOT NULL,
	"adapter_mode" "adapter_mode" NOT NULL,
	"state" "job_state" DEFAULT 'QUEUED' NOT NULL,
	"outcome" text,
	"error" text,
	"attempt" integer DEFAULT 0 NOT NULL,
	"started_at" timestamp with time zone,
	"completed_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "anomaly_cases" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"provenance" "provenance" NOT NULL,
	"code" text NOT NULL,
	"type" "anomaly_type" NOT NULL,
	"severity" "severity" NOT NULL,
	"reason_code" text NOT NULL,
	"explanation_th" text NOT NULL,
	"plot_id" uuid,
	"season_id" uuid,
	"assignee_id" uuid,
	"related_entities" jsonb NOT NULL,
	"evidence" jsonb NOT NULL,
	"detected_at" timestamp with time zone NOT NULL,
	"status" "case_status" DEFAULT 'NEW' NOT NULL,
	"dedupe_key" text NOT NULL,
	CONSTRAINT "anomaly_cases_organizationId_dedupeKey_unique" UNIQUE("organization_id","dedupe_key"),
	CONSTRAINT "anomaly_cases_organizationId_code_unique" UNIQUE("organization_id","code")
);
--> statement-breakpoint
CREATE TABLE "appeals" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"provenance" "provenance" NOT NULL,
	"decision_id" uuid NOT NULL,
	"reason" text NOT NULL,
	"evidence_refs" jsonb NOT NULL,
	"status" "appeal_status" DEFAULT 'OPEN' NOT NULL
);
--> statement-breakpoint
CREATE TABLE "attachments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"provenance" "provenance" NOT NULL,
	"investigation_id" uuid NOT NULL,
	"note_id" uuid,
	"filename" text NOT NULL,
	"content_type" text NOT NULL,
	"byte_size" integer NOT NULL,
	"storage_key" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "audit_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"actor_id" uuid,
	"actor_roles" jsonb NOT NULL,
	"action" text NOT NULL,
	"entity" text NOT NULL,
	"entity_id" uuid NOT NULL,
	"before" jsonb,
	"after" jsonb,
	"ip_hash" text,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	"provenance" "provenance" NOT NULL
);
--> statement-breakpoint
CREATE TABLE "crop_seasons" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"provenance" "provenance" NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"starts_on" date NOT NULL,
	"ends_on" date NOT NULL,
	CONSTRAINT "crop_seasons_organizationId_code_unique" UNIQUE("organization_id","code"),
	CONSTRAINT "crop_season_dates" CHECK ("crop_seasons"."ends_on" >= "crop_seasons"."starts_on")
);
--> statement-breakpoint
CREATE TABLE "evidence_files" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"provenance" "provenance" NOT NULL,
	"plot_id" uuid NOT NULL,
	"filename" text NOT NULL,
	"content_type" text DEFAULT 'image/svg+xml' NOT NULL,
	"svg" text NOT NULL,
	"source_file" text NOT NULL,
	CONSTRAINT "evidence_files_plotId_sourceFile_unique" UNIQUE("plot_id","source_file")
);
--> statement-breakpoint
CREATE TABLE "factory_intakes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"provenance" "provenance" NOT NULL,
	"transaction_id" uuid NOT NULL,
	"factory_id" uuid NOT NULL,
	"lot_id" uuid NOT NULL,
	"weight_kg" numeric(14, 3) NOT NULL,
	CONSTRAINT "factory_intakes_transactionId_unique" UNIQUE("transaction_id")
);
--> statement-breakpoint
CREATE TABLE "farmers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"provenance" "provenance" NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"supplier_id" uuid,
	"phone" text,
	CONSTRAINT "farmers_organizationId_code_unique" UNIQUE("organization_id","code")
);
--> statement-breakpoint
CREATE TABLE "ground_truth_labels" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"provenance" "provenance" NOT NULL,
	"code" text NOT NULL,
	"type" "label_type" NOT NULL,
	"plot_id" uuid,
	"transaction_id" uuid,
	"season_id" uuid,
	"expected" jsonb NOT NULL,
	CONSTRAINT "ground_truth_labels_organizationId_code_unique" UNIQUE("organization_id","code"),
	CONSTRAINT "truth_provenance" CHECK (("ground_truth_labels"."type" = 'ML_REFERENCE' and "ground_truth_labels"."provenance" = 'FORESTIX_TRAIN') or ("ground_truth_labels"."type" <> 'ML_REFERENCE' and "ground_truth_labels"."provenance" = 'SYNTHETIC'))
);
--> statement-breakpoint
CREATE TABLE "import_jobs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"provenance" "provenance" NOT NULL,
	"kind" text NOT NULL,
	"state" "job_state" DEFAULT 'QUEUED' NOT NULL,
	"source_file" text NOT NULL,
	"summary" jsonb
);
--> statement-breakpoint
CREATE TABLE "investigation_notes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"provenance" "provenance" NOT NULL,
	"investigation_id" uuid NOT NULL,
	"body" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "investigations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"provenance" "provenance" NOT NULL,
	"case_id" uuid NOT NULL,
	"investigator_id" uuid,
	"status" "investigation_state" DEFAULT 'OPEN' NOT NULL,
	"closed_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "lot_transfers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"provenance" "provenance" NOT NULL,
	"parent_lot_id" uuid NOT NULL,
	"child_lot_id" uuid NOT NULL,
	"quantity_kg" numeric(14, 3) NOT NULL,
	"kind" "lot_transfer_kind" NOT NULL,
	CONSTRAINT "different_transfer_lots" CHECK ("lot_transfers"."parent_lot_id" <> "lot_transfers"."child_lot_id")
);
--> statement-breakpoint
CREATE TABLE "lots" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"provenance" "provenance" NOT NULL,
	"code" text NOT NULL,
	"holder_id" uuid NOT NULL,
	"season_id" uuid NOT NULL,
	CONSTRAINT "lots_organizationId_code_unique" UNIQUE("organization_id","code")
);
--> statement-breakpoint
CREATE TABLE "ml_analysis_results" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"provenance" "provenance" NOT NULL,
	"plot_id" uuid NOT NULL,
	"job_id" uuid,
	"evidence_id" uuid,
	"district" text,
	"area_rai" numeric(14, 3),
	"pure_pixels" integer,
	"is_small_plot" boolean,
	"mod_a_class" text,
	"mod_a_conf" double precision,
	"mod_a_prob_forest" double precision,
	"break_date" date,
	"dndvi" double precision,
	"dnbr" double precision,
	"dvh" double precision,
	"trigger_sensor" text,
	"persistence_passed" boolean,
	"model_status" "model_status",
	"max_yield_quota_kg" numeric(14, 3),
	"adapter_mode" "adapter_mode" NOT NULL,
	"model_version" text NOT NULL,
	"source_file" text,
	"raw" jsonb,
	"analyzed_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ml_analysis_results_jobId_unique" UNIQUE("job_id")
);
--> statement-breakpoint
CREATE TABLE "organizations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"slug" text NOT NULL,
	"name" text NOT NULL,
	"provenance" "provenance" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "organizations_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "plot_versions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"provenance" "provenance" NOT NULL,
	"plot_id" uuid NOT NULL,
	"version" integer NOT NULL,
	"geometry" jsonb NOT NULL,
	"attributes" jsonb NOT NULL,
	"reason" text NOT NULL,
	"changed_by" uuid,
	CONSTRAINT "plot_versions_plotId_version_unique" UNIQUE("plot_id","version")
);
--> statement-breakpoint
CREATE TABLE "plots" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"provenance" "provenance" NOT NULL,
	"code" text NOT NULL,
	"farmer_id" uuid NOT NULL,
	"district" text NOT NULL,
	"area_rai" numeric(14, 3) NOT NULL,
	"geometry" jsonb NOT NULL,
	"min_lng" numeric(11, 8) NOT NULL,
	"min_lat" numeric(11, 8) NOT NULL,
	"max_lng" numeric(11, 8) NOT NULL,
	"max_lat" numeric(11, 8) NOT NULL,
	"final_verified_status" "final_status" DEFAULT 'PENDING' NOT NULL,
	"procurement_eligibility" "procurement_eligibility" DEFAULT 'PENDING_REVIEW' NOT NULL,
	"investigation_status" "investigation_state" DEFAULT 'NONE' NOT NULL,
	CONSTRAINT "plots_organizationId_code_unique" UNIQUE("organization_id","code")
);
--> statement-breakpoint
CREATE TABLE "review_decisions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"provenance" "provenance" NOT NULL,
	"plot_id" uuid NOT NULL,
	"investigation_id" uuid,
	"status" "final_status" NOT NULL,
	"reason" text NOT NULL,
	"evidence_refs" jsonb NOT NULL,
	"decided_by" uuid NOT NULL,
	"approved_by" uuid,
	"approved_at" timestamp with time zone,
	CONSTRAINT "different_review_approver" CHECK ("review_decisions"."approved_by" <> "review_decisions"."decided_by")
);
--> statement-breakpoint
CREATE TABLE "risk_assessments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"provenance" "provenance" NOT NULL,
	"plot_id" uuid NOT NULL,
	"season_id" uuid,
	"level" "risk_level" NOT NULL,
	"score" integer NOT NULL,
	"reasons" jsonb NOT NULL,
	"rules_version" integer NOT NULL,
	"analyzed_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "roles" (
	"code" "role_code" PRIMARY KEY NOT NULL,
	"provenance" "provenance" NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"provenance" "provenance" NOT NULL,
	"user_id" uuid NOT NULL,
	"token_hash" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"revoked_at" timestamp with time zone,
	CONSTRAINT "sessions_tokenHash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
CREATE TABLE "stock_ledger" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"provenance" "provenance" NOT NULL,
	"holder_id" uuid NOT NULL,
	"lot_id" uuid NOT NULL,
	"season_id" uuid NOT NULL,
	"transaction_id" uuid,
	"approver_id" uuid,
	"movement" "ledger_movement" NOT NULL,
	"quantity_kg" numeric(14, 3) NOT NULL,
	"reason" text,
	"occurred_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "suppliers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"provenance" "provenance" NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"type" "supplier_type" NOT NULL,
	"parent_supplier_id" uuid,
	CONSTRAINT "suppliers_organizationId_code_unique" UNIQUE("organization_id","code")
);
--> statement-breakpoint
CREATE TABLE "system_settings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"provenance" "provenance" NOT NULL,
	"key" text NOT NULL,
	"version" integer NOT NULL,
	"value" jsonb NOT NULL,
	"reason" text NOT NULL,
	"effective_at" timestamp with time zone NOT NULL,
	CONSTRAINT "system_settings_organizationId_key_version_unique" UNIQUE("organization_id","key","version")
);
--> statement-breakpoint
CREATE TABLE "transactions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"provenance" "provenance" NOT NULL,
	"code" text NOT NULL,
	"type" "transaction_type" NOT NULL,
	"ref_transaction_id" uuid,
	"external_ref" text,
	"document_hash" text NOT NULL,
	"weight_kg" numeric(14, 3) NOT NULL,
	"moisture_pct" numeric(5, 2),
	"supplier_id" uuid NOT NULL,
	"counterparty_id" uuid,
	"source_plot_id" uuid,
	"lot_id" uuid,
	"vehicle_id" uuid,
	"season_id" uuid NOT NULL,
	"occurred_at" timestamp with time zone NOT NULL,
	"status" "transaction_status" DEFAULT 'ACTIVE' NOT NULL,
	CONSTRAINT "transactions_organizationId_code_unique" UNIQUE("organization_id","code")
);
--> statement-breakpoint
CREATE TABLE "user_roles" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"provenance" "provenance" NOT NULL,
	"user_id" uuid NOT NULL,
	"role" "role_code" NOT NULL,
	CONSTRAINT "user_roles_userId_role_unique" UNIQUE("user_id","role")
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"provenance" "provenance" NOT NULL,
	"email" text NOT NULL,
	"name" text NOT NULL,
	"password_hash" text NOT NULL,
	"supplier_id" uuid,
	"active" boolean DEFAULT true NOT NULL,
	CONSTRAINT "users_email_unique" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE "validation_runs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"provenance" "provenance" NOT NULL,
	"git_sha" text NOT NULL,
	"dataset" text NOT NULL,
	"metrics" jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "vehicles" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"provenance" "provenance" NOT NULL,
	"code" text NOT NULL,
	"supplier_id" uuid NOT NULL,
	"registration" text NOT NULL,
	CONSTRAINT "vehicles_organizationId_code_unique" UNIQUE("organization_id","code")
);
--> statement-breakpoint
CREATE TABLE "yield_quotas" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"provenance" "provenance" NOT NULL,
	"plot_id" uuid NOT NULL,
	"season_id" uuid NOT NULL,
	"policy_id" uuid NOT NULL,
	"quota_source_policy_version" integer NOT NULL,
	"cap_kg" numeric(14, 3) NOT NULL,
	"approved_quota_kg" numeric(14, 3) NOT NULL,
	"consumed_kg" numeric(14, 3) DEFAULT '0' NOT NULL,
	CONSTRAINT "yield_quotas_plotId_seasonId_unique" UNIQUE("plot_id","season_id")
);
--> statement-breakpoint
ALTER TABLE "analysis_jobs" ADD CONSTRAINT "analysis_jobs_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "analysis_jobs" ADD CONSTRAINT "analysis_jobs_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "analysis_jobs" ADD CONSTRAINT "analysis_jobs_plot_id_plots_id_fk" FOREIGN KEY ("plot_id") REFERENCES "public"."plots"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "anomaly_cases" ADD CONSTRAINT "anomaly_cases_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "anomaly_cases" ADD CONSTRAINT "anomaly_cases_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "anomaly_cases" ADD CONSTRAINT "anomaly_cases_plot_id_plots_id_fk" FOREIGN KEY ("plot_id") REFERENCES "public"."plots"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "anomaly_cases" ADD CONSTRAINT "anomaly_cases_season_id_crop_seasons_id_fk" FOREIGN KEY ("season_id") REFERENCES "public"."crop_seasons"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "anomaly_cases" ADD CONSTRAINT "anomaly_cases_assignee_id_users_id_fk" FOREIGN KEY ("assignee_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "appeals" ADD CONSTRAINT "appeals_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "appeals" ADD CONSTRAINT "appeals_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "appeals" ADD CONSTRAINT "appeals_decision_id_review_decisions_id_fk" FOREIGN KEY ("decision_id") REFERENCES "public"."review_decisions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attachments" ADD CONSTRAINT "attachments_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attachments" ADD CONSTRAINT "attachments_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attachments" ADD CONSTRAINT "attachments_investigation_id_investigations_id_fk" FOREIGN KEY ("investigation_id") REFERENCES "public"."investigations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attachments" ADD CONSTRAINT "attachments_note_id_investigation_notes_id_fk" FOREIGN KEY ("note_id") REFERENCES "public"."investigation_notes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_actor_id_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "crop_seasons" ADD CONSTRAINT "crop_seasons_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "crop_seasons" ADD CONSTRAINT "crop_seasons_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "evidence_files" ADD CONSTRAINT "evidence_files_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "evidence_files" ADD CONSTRAINT "evidence_files_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "evidence_files" ADD CONSTRAINT "evidence_files_plot_id_plots_id_fk" FOREIGN KEY ("plot_id") REFERENCES "public"."plots"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "factory_intakes" ADD CONSTRAINT "factory_intakes_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "factory_intakes" ADD CONSTRAINT "factory_intakes_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "factory_intakes" ADD CONSTRAINT "factory_intakes_transaction_id_transactions_id_fk" FOREIGN KEY ("transaction_id") REFERENCES "public"."transactions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "factory_intakes" ADD CONSTRAINT "factory_intakes_factory_id_suppliers_id_fk" FOREIGN KEY ("factory_id") REFERENCES "public"."suppliers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "factory_intakes" ADD CONSTRAINT "factory_intakes_lot_id_lots_id_fk" FOREIGN KEY ("lot_id") REFERENCES "public"."lots"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "farmers" ADD CONSTRAINT "farmers_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "farmers" ADD CONSTRAINT "farmers_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "farmers" ADD CONSTRAINT "farmers_supplier_id_suppliers_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "public"."suppliers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ground_truth_labels" ADD CONSTRAINT "ground_truth_labels_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ground_truth_labels" ADD CONSTRAINT "ground_truth_labels_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ground_truth_labels" ADD CONSTRAINT "ground_truth_labels_plot_id_plots_id_fk" FOREIGN KEY ("plot_id") REFERENCES "public"."plots"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ground_truth_labels" ADD CONSTRAINT "ground_truth_labels_transaction_id_transactions_id_fk" FOREIGN KEY ("transaction_id") REFERENCES "public"."transactions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ground_truth_labels" ADD CONSTRAINT "ground_truth_labels_season_id_crop_seasons_id_fk" FOREIGN KEY ("season_id") REFERENCES "public"."crop_seasons"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "import_jobs" ADD CONSTRAINT "import_jobs_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "import_jobs" ADD CONSTRAINT "import_jobs_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "investigation_notes" ADD CONSTRAINT "investigation_notes_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "investigation_notes" ADD CONSTRAINT "investigation_notes_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "investigation_notes" ADD CONSTRAINT "investigation_notes_investigation_id_investigations_id_fk" FOREIGN KEY ("investigation_id") REFERENCES "public"."investigations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "investigations" ADD CONSTRAINT "investigations_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "investigations" ADD CONSTRAINT "investigations_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "investigations" ADD CONSTRAINT "investigations_case_id_anomaly_cases_id_fk" FOREIGN KEY ("case_id") REFERENCES "public"."anomaly_cases"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "investigations" ADD CONSTRAINT "investigations_investigator_id_users_id_fk" FOREIGN KEY ("investigator_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lot_transfers" ADD CONSTRAINT "lot_transfers_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lot_transfers" ADD CONSTRAINT "lot_transfers_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lot_transfers" ADD CONSTRAINT "lot_transfers_parent_lot_id_lots_id_fk" FOREIGN KEY ("parent_lot_id") REFERENCES "public"."lots"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lot_transfers" ADD CONSTRAINT "lot_transfers_child_lot_id_lots_id_fk" FOREIGN KEY ("child_lot_id") REFERENCES "public"."lots"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lots" ADD CONSTRAINT "lots_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lots" ADD CONSTRAINT "lots_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lots" ADD CONSTRAINT "lots_holder_id_suppliers_id_fk" FOREIGN KEY ("holder_id") REFERENCES "public"."suppliers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lots" ADD CONSTRAINT "lots_season_id_crop_seasons_id_fk" FOREIGN KEY ("season_id") REFERENCES "public"."crop_seasons"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ml_analysis_results" ADD CONSTRAINT "ml_analysis_results_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ml_analysis_results" ADD CONSTRAINT "ml_analysis_results_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ml_analysis_results" ADD CONSTRAINT "ml_analysis_results_plot_id_plots_id_fk" FOREIGN KEY ("plot_id") REFERENCES "public"."plots"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ml_analysis_results" ADD CONSTRAINT "ml_analysis_results_job_id_analysis_jobs_id_fk" FOREIGN KEY ("job_id") REFERENCES "public"."analysis_jobs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ml_analysis_results" ADD CONSTRAINT "ml_analysis_results_evidence_id_evidence_files_id_fk" FOREIGN KEY ("evidence_id") REFERENCES "public"."evidence_files"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plot_versions" ADD CONSTRAINT "plot_versions_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plot_versions" ADD CONSTRAINT "plot_versions_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plot_versions" ADD CONSTRAINT "plot_versions_plot_id_plots_id_fk" FOREIGN KEY ("plot_id") REFERENCES "public"."plots"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plot_versions" ADD CONSTRAINT "plot_versions_changed_by_users_id_fk" FOREIGN KEY ("changed_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plots" ADD CONSTRAINT "plots_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plots" ADD CONSTRAINT "plots_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plots" ADD CONSTRAINT "plots_farmer_id_farmers_id_fk" FOREIGN KEY ("farmer_id") REFERENCES "public"."farmers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "review_decisions" ADD CONSTRAINT "review_decisions_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "review_decisions" ADD CONSTRAINT "review_decisions_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "review_decisions" ADD CONSTRAINT "review_decisions_plot_id_plots_id_fk" FOREIGN KEY ("plot_id") REFERENCES "public"."plots"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "review_decisions" ADD CONSTRAINT "review_decisions_investigation_id_investigations_id_fk" FOREIGN KEY ("investigation_id") REFERENCES "public"."investigations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "review_decisions" ADD CONSTRAINT "review_decisions_decided_by_users_id_fk" FOREIGN KEY ("decided_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "review_decisions" ADD CONSTRAINT "review_decisions_approved_by_users_id_fk" FOREIGN KEY ("approved_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "risk_assessments" ADD CONSTRAINT "risk_assessments_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "risk_assessments" ADD CONSTRAINT "risk_assessments_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "risk_assessments" ADD CONSTRAINT "risk_assessments_plot_id_plots_id_fk" FOREIGN KEY ("plot_id") REFERENCES "public"."plots"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "risk_assessments" ADD CONSTRAINT "risk_assessments_season_id_crop_seasons_id_fk" FOREIGN KEY ("season_id") REFERENCES "public"."crop_seasons"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_ledger" ADD CONSTRAINT "stock_ledger_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_ledger" ADD CONSTRAINT "stock_ledger_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_ledger" ADD CONSTRAINT "stock_ledger_holder_id_suppliers_id_fk" FOREIGN KEY ("holder_id") REFERENCES "public"."suppliers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_ledger" ADD CONSTRAINT "stock_ledger_lot_id_lots_id_fk" FOREIGN KEY ("lot_id") REFERENCES "public"."lots"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_ledger" ADD CONSTRAINT "stock_ledger_season_id_crop_seasons_id_fk" FOREIGN KEY ("season_id") REFERENCES "public"."crop_seasons"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_ledger" ADD CONSTRAINT "stock_ledger_transaction_id_transactions_id_fk" FOREIGN KEY ("transaction_id") REFERENCES "public"."transactions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_ledger" ADD CONSTRAINT "stock_ledger_approver_id_users_id_fk" FOREIGN KEY ("approver_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "suppliers" ADD CONSTRAINT "suppliers_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "suppliers" ADD CONSTRAINT "suppliers_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "suppliers" ADD CONSTRAINT "suppliers_parent_supplier_id_suppliers_id_fk" FOREIGN KEY ("parent_supplier_id") REFERENCES "public"."suppliers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "system_settings" ADD CONSTRAINT "system_settings_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "system_settings" ADD CONSTRAINT "system_settings_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_ref_transaction_id_transactions_id_fk" FOREIGN KEY ("ref_transaction_id") REFERENCES "public"."transactions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_supplier_id_suppliers_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "public"."suppliers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_counterparty_id_suppliers_id_fk" FOREIGN KEY ("counterparty_id") REFERENCES "public"."suppliers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_source_plot_id_plots_id_fk" FOREIGN KEY ("source_plot_id") REFERENCES "public"."plots"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_lot_id_lots_id_fk" FOREIGN KEY ("lot_id") REFERENCES "public"."lots"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_vehicle_id_vehicles_id_fk" FOREIGN KEY ("vehicle_id") REFERENCES "public"."vehicles"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_season_id_crop_seasons_id_fk" FOREIGN KEY ("season_id") REFERENCES "public"."crop_seasons"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_roles" ADD CONSTRAINT "user_roles_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_roles" ADD CONSTRAINT "user_roles_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_roles" ADD CONSTRAINT "user_roles_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_roles" ADD CONSTRAINT "user_roles_role_roles_code_fk" FOREIGN KEY ("role") REFERENCES "public"."roles"("code") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_supplier_id_suppliers_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "public"."suppliers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "validation_runs" ADD CONSTRAINT "validation_runs_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "validation_runs" ADD CONSTRAINT "validation_runs_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vehicles" ADD CONSTRAINT "vehicles_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vehicles" ADD CONSTRAINT "vehicles_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vehicles" ADD CONSTRAINT "vehicles_supplier_id_suppliers_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "public"."suppliers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "yield_quotas" ADD CONSTRAINT "yield_quotas_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "yield_quotas" ADD CONSTRAINT "yield_quotas_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "yield_quotas" ADD CONSTRAINT "yield_quotas_plot_id_plots_id_fk" FOREIGN KEY ("plot_id") REFERENCES "public"."plots"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "yield_quotas" ADD CONSTRAINT "yield_quotas_season_id_crop_seasons_id_fk" FOREIGN KEY ("season_id") REFERENCES "public"."crop_seasons"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "yield_quotas" ADD CONSTRAINT "yield_quotas_policy_id_system_settings_id_fk" FOREIGN KEY ("policy_id") REFERENCES "public"."system_settings"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "analysis_jobs_organization_id_index" ON "analysis_jobs" USING btree ("organization_id");--> statement-breakpoint
CREATE INDEX "analysis_jobs_created_by_index" ON "analysis_jobs" USING btree ("created_by");--> statement-breakpoint
CREATE INDEX "analysis_jobs_plot_id_index" ON "analysis_jobs" USING btree ("plot_id");--> statement-breakpoint
CREATE INDEX "analysis_jobs_state_created_at_index" ON "analysis_jobs" USING btree ("state","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "analysis_jobs_one_active_plot" ON "analysis_jobs" USING btree ("plot_id") WHERE "analysis_jobs"."state" in ('QUEUED', 'PROCESSING');--> statement-breakpoint
CREATE INDEX "anomaly_cases_organization_id_index" ON "anomaly_cases" USING btree ("organization_id");--> statement-breakpoint
CREATE INDEX "anomaly_cases_created_by_index" ON "anomaly_cases" USING btree ("created_by");--> statement-breakpoint
CREATE INDEX "anomaly_cases_plot_id_index" ON "anomaly_cases" USING btree ("plot_id");--> statement-breakpoint
CREATE INDEX "anomaly_cases_season_id_index" ON "anomaly_cases" USING btree ("season_id");--> statement-breakpoint
CREATE INDEX "anomaly_cases_assignee_id_index" ON "anomaly_cases" USING btree ("assignee_id");--> statement-breakpoint
CREATE INDEX "appeals_organization_id_index" ON "appeals" USING btree ("organization_id");--> statement-breakpoint
CREATE INDEX "appeals_created_by_index" ON "appeals" USING btree ("created_by");--> statement-breakpoint
CREATE INDEX "appeals_decision_id_index" ON "appeals" USING btree ("decision_id");--> statement-breakpoint
CREATE INDEX "attachments_organization_id_index" ON "attachments" USING btree ("organization_id");--> statement-breakpoint
CREATE INDEX "attachments_created_by_index" ON "attachments" USING btree ("created_by");--> statement-breakpoint
CREATE INDEX "attachments_investigation_id_index" ON "attachments" USING btree ("investigation_id");--> statement-breakpoint
CREATE INDEX "attachments_note_id_index" ON "attachments" USING btree ("note_id");--> statement-breakpoint
CREATE INDEX "audit_logs_actor_id_index" ON "audit_logs" USING btree ("actor_id");--> statement-breakpoint
CREATE INDEX "audit_logs_organization_id_at_index" ON "audit_logs" USING btree ("organization_id","at");--> statement-breakpoint
CREATE INDEX "audit_logs_entity_entity_id_index" ON "audit_logs" USING btree ("entity","entity_id");--> statement-breakpoint
CREATE INDEX "crop_seasons_organization_id_index" ON "crop_seasons" USING btree ("organization_id");--> statement-breakpoint
CREATE INDEX "crop_seasons_created_by_index" ON "crop_seasons" USING btree ("created_by");--> statement-breakpoint
CREATE INDEX "evidence_files_organization_id_index" ON "evidence_files" USING btree ("organization_id");--> statement-breakpoint
CREATE INDEX "evidence_files_created_by_index" ON "evidence_files" USING btree ("created_by");--> statement-breakpoint
CREATE INDEX "evidence_files_plot_id_index" ON "evidence_files" USING btree ("plot_id");--> statement-breakpoint
CREATE INDEX "factory_intakes_organization_id_index" ON "factory_intakes" USING btree ("organization_id");--> statement-breakpoint
CREATE INDEX "factory_intakes_created_by_index" ON "factory_intakes" USING btree ("created_by");--> statement-breakpoint
CREATE INDEX "factory_intakes_factory_id_index" ON "factory_intakes" USING btree ("factory_id");--> statement-breakpoint
CREATE INDEX "factory_intakes_lot_id_index" ON "factory_intakes" USING btree ("lot_id");--> statement-breakpoint
CREATE INDEX "farmers_organization_id_index" ON "farmers" USING btree ("organization_id");--> statement-breakpoint
CREATE INDEX "farmers_created_by_index" ON "farmers" USING btree ("created_by");--> statement-breakpoint
CREATE INDEX "farmers_supplier_id_index" ON "farmers" USING btree ("supplier_id");--> statement-breakpoint
CREATE INDEX "ground_truth_labels_organization_id_index" ON "ground_truth_labels" USING btree ("organization_id");--> statement-breakpoint
CREATE INDEX "ground_truth_labels_created_by_index" ON "ground_truth_labels" USING btree ("created_by");--> statement-breakpoint
CREATE INDEX "ground_truth_labels_plot_id_index" ON "ground_truth_labels" USING btree ("plot_id");--> statement-breakpoint
CREATE INDEX "ground_truth_labels_transaction_id_index" ON "ground_truth_labels" USING btree ("transaction_id");--> statement-breakpoint
CREATE INDEX "ground_truth_labels_season_id_index" ON "ground_truth_labels" USING btree ("season_id");--> statement-breakpoint
CREATE INDEX "import_jobs_organization_id_index" ON "import_jobs" USING btree ("organization_id");--> statement-breakpoint
CREATE INDEX "import_jobs_created_by_index" ON "import_jobs" USING btree ("created_by");--> statement-breakpoint
CREATE INDEX "investigation_notes_organization_id_index" ON "investigation_notes" USING btree ("organization_id");--> statement-breakpoint
CREATE INDEX "investigation_notes_created_by_index" ON "investigation_notes" USING btree ("created_by");--> statement-breakpoint
CREATE INDEX "investigation_notes_investigation_id_index" ON "investigation_notes" USING btree ("investigation_id");--> statement-breakpoint
CREATE INDEX "investigations_organization_id_index" ON "investigations" USING btree ("organization_id");--> statement-breakpoint
CREATE INDEX "investigations_created_by_index" ON "investigations" USING btree ("created_by");--> statement-breakpoint
CREATE INDEX "investigations_case_id_index" ON "investigations" USING btree ("case_id");--> statement-breakpoint
CREATE INDEX "investigations_investigator_id_index" ON "investigations" USING btree ("investigator_id");--> statement-breakpoint
CREATE INDEX "lot_transfers_organization_id_index" ON "lot_transfers" USING btree ("organization_id");--> statement-breakpoint
CREATE INDEX "lot_transfers_created_by_index" ON "lot_transfers" USING btree ("created_by");--> statement-breakpoint
CREATE INDEX "lot_transfers_parent_lot_id_index" ON "lot_transfers" USING btree ("parent_lot_id");--> statement-breakpoint
CREATE INDEX "lot_transfers_child_lot_id_index" ON "lot_transfers" USING btree ("child_lot_id");--> statement-breakpoint
CREATE INDEX "lots_organization_id_index" ON "lots" USING btree ("organization_id");--> statement-breakpoint
CREATE INDEX "lots_created_by_index" ON "lots" USING btree ("created_by");--> statement-breakpoint
CREATE INDEX "lots_holder_id_index" ON "lots" USING btree ("holder_id");--> statement-breakpoint
CREATE INDEX "lots_season_id_index" ON "lots" USING btree ("season_id");--> statement-breakpoint
CREATE INDEX "ml_analysis_results_organization_id_index" ON "ml_analysis_results" USING btree ("organization_id");--> statement-breakpoint
CREATE INDEX "ml_analysis_results_created_by_index" ON "ml_analysis_results" USING btree ("created_by");--> statement-breakpoint
CREATE INDEX "ml_analysis_results_evidence_id_index" ON "ml_analysis_results" USING btree ("evidence_id");--> statement-breakpoint
CREATE INDEX "ml_analysis_results_plot_id_analyzed_at_index" ON "ml_analysis_results" USING btree ("plot_id","analyzed_at");--> statement-breakpoint
CREATE INDEX "plot_versions_organization_id_index" ON "plot_versions" USING btree ("organization_id");--> statement-breakpoint
CREATE INDEX "plot_versions_created_by_index" ON "plot_versions" USING btree ("created_by");--> statement-breakpoint
CREATE INDEX "plot_versions_changed_by_index" ON "plot_versions" USING btree ("changed_by");--> statement-breakpoint
CREATE INDEX "plots_organization_id_index" ON "plots" USING btree ("organization_id");--> statement-breakpoint
CREATE INDEX "plots_created_by_index" ON "plots" USING btree ("created_by");--> statement-breakpoint
CREATE INDEX "plots_farmer_id_index" ON "plots" USING btree ("farmer_id");--> statement-breakpoint
CREATE INDEX "plots_organization_id_min_lng_max_lng_min_lat_max_lat_index" ON "plots" USING btree ("organization_id","min_lng","max_lng","min_lat","max_lat");--> statement-breakpoint
CREATE INDEX "review_decisions_organization_id_index" ON "review_decisions" USING btree ("organization_id");--> statement-breakpoint
CREATE INDEX "review_decisions_created_by_index" ON "review_decisions" USING btree ("created_by");--> statement-breakpoint
CREATE INDEX "review_decisions_investigation_id_index" ON "review_decisions" USING btree ("investigation_id");--> statement-breakpoint
CREATE INDEX "review_decisions_decided_by_index" ON "review_decisions" USING btree ("decided_by");--> statement-breakpoint
CREATE INDEX "review_decisions_approved_by_index" ON "review_decisions" USING btree ("approved_by");--> statement-breakpoint
CREATE INDEX "review_decisions_plot_id_created_at_index" ON "review_decisions" USING btree ("plot_id","created_at");--> statement-breakpoint
CREATE INDEX "risk_assessments_organization_id_index" ON "risk_assessments" USING btree ("organization_id");--> statement-breakpoint
CREATE INDEX "risk_assessments_created_by_index" ON "risk_assessments" USING btree ("created_by");--> statement-breakpoint
CREATE INDEX "risk_assessments_season_id_index" ON "risk_assessments" USING btree ("season_id");--> statement-breakpoint
CREATE INDEX "risk_assessments_plot_id_analyzed_at_index" ON "risk_assessments" USING btree ("plot_id","analyzed_at");--> statement-breakpoint
CREATE INDEX "sessions_organization_id_index" ON "sessions" USING btree ("organization_id");--> statement-breakpoint
CREATE INDEX "sessions_created_by_index" ON "sessions" USING btree ("created_by");--> statement-breakpoint
CREATE INDEX "sessions_user_id_index" ON "sessions" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "sessions_expires_at_index" ON "sessions" USING btree ("expires_at");--> statement-breakpoint
CREATE INDEX "stock_ledger_organization_id_index" ON "stock_ledger" USING btree ("organization_id");--> statement-breakpoint
CREATE INDEX "stock_ledger_created_by_index" ON "stock_ledger" USING btree ("created_by");--> statement-breakpoint
CREATE INDEX "stock_ledger_lot_id_index" ON "stock_ledger" USING btree ("lot_id");--> statement-breakpoint
CREATE INDEX "stock_ledger_season_id_index" ON "stock_ledger" USING btree ("season_id");--> statement-breakpoint
CREATE INDEX "stock_ledger_transaction_id_index" ON "stock_ledger" USING btree ("transaction_id");--> statement-breakpoint
CREATE INDEX "stock_ledger_approver_id_index" ON "stock_ledger" USING btree ("approver_id");--> statement-breakpoint
CREATE INDEX "stock_ledger_holder_id_lot_id_season_id_index" ON "stock_ledger" USING btree ("holder_id","lot_id","season_id");--> statement-breakpoint
CREATE INDEX "suppliers_organization_id_index" ON "suppliers" USING btree ("organization_id");--> statement-breakpoint
CREATE INDEX "suppliers_created_by_index" ON "suppliers" USING btree ("created_by");--> statement-breakpoint
CREATE INDEX "suppliers_parent_supplier_id_index" ON "suppliers" USING btree ("parent_supplier_id");--> statement-breakpoint
CREATE INDEX "system_settings_organization_id_index" ON "system_settings" USING btree ("organization_id");--> statement-breakpoint
CREATE INDEX "system_settings_created_by_index" ON "system_settings" USING btree ("created_by");--> statement-breakpoint
CREATE INDEX "transactions_organization_id_index" ON "transactions" USING btree ("organization_id");--> statement-breakpoint
CREATE INDEX "transactions_created_by_index" ON "transactions" USING btree ("created_by");--> statement-breakpoint
CREATE INDEX "transactions_ref_transaction_id_index" ON "transactions" USING btree ("ref_transaction_id");--> statement-breakpoint
CREATE INDEX "transactions_supplier_id_index" ON "transactions" USING btree ("supplier_id");--> statement-breakpoint
CREATE INDEX "transactions_counterparty_id_index" ON "transactions" USING btree ("counterparty_id");--> statement-breakpoint
CREATE INDEX "transactions_source_plot_id_index" ON "transactions" USING btree ("source_plot_id");--> statement-breakpoint
CREATE INDEX "transactions_lot_id_index" ON "transactions" USING btree ("lot_id");--> statement-breakpoint
CREATE INDEX "transactions_vehicle_id_index" ON "transactions" USING btree ("vehicle_id");--> statement-breakpoint
CREATE INDEX "transactions_season_id_index" ON "transactions" USING btree ("season_id");--> statement-breakpoint
CREATE INDEX "transactions_document_hash_index" ON "transactions" USING btree ("document_hash");--> statement-breakpoint
CREATE UNIQUE INDEX "transactions_org_external_ref" ON "transactions" USING btree ("organization_id","external_ref") WHERE "transactions"."external_ref" is not null;--> statement-breakpoint
CREATE INDEX "user_roles_organization_id_index" ON "user_roles" USING btree ("organization_id");--> statement-breakpoint
CREATE INDEX "user_roles_created_by_index" ON "user_roles" USING btree ("created_by");--> statement-breakpoint
CREATE INDEX "user_roles_user_id_index" ON "user_roles" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "user_roles_role_index" ON "user_roles" USING btree ("role");--> statement-breakpoint
CREATE INDEX "users_organization_id_index" ON "users" USING btree ("organization_id");--> statement-breakpoint
CREATE INDEX "users_created_by_index" ON "users" USING btree ("created_by");--> statement-breakpoint
CREATE INDEX "users_supplier_id_index" ON "users" USING btree ("supplier_id");--> statement-breakpoint
CREATE INDEX "validation_runs_organization_id_index" ON "validation_runs" USING btree ("organization_id");--> statement-breakpoint
CREATE INDEX "validation_runs_created_by_index" ON "validation_runs" USING btree ("created_by");--> statement-breakpoint
CREATE INDEX "vehicles_organization_id_index" ON "vehicles" USING btree ("organization_id");--> statement-breakpoint
CREATE INDEX "vehicles_created_by_index" ON "vehicles" USING btree ("created_by");--> statement-breakpoint
CREATE INDEX "vehicles_supplier_id_index" ON "vehicles" USING btree ("supplier_id");--> statement-breakpoint
CREATE INDEX "yield_quotas_organization_id_index" ON "yield_quotas" USING btree ("organization_id");--> statement-breakpoint
CREATE INDEX "yield_quotas_created_by_index" ON "yield_quotas" USING btree ("created_by");--> statement-breakpoint
CREATE INDEX "yield_quotas_season_id_index" ON "yield_quotas" USING btree ("season_id");--> statement-breakpoint
CREATE INDEX "yield_quotas_policy_id_index" ON "yield_quotas" USING btree ("policy_id");