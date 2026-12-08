CREATE TYPE "public"."visit_outcome" AS ENUM('ENCROACHMENT', 'NO_ENCROACHMENT', 'INSUFFICIENT');--> statement-breakpoint
CREATE TABLE "case_decisions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"provenance" "provenance" NOT NULL,
	"case_id" uuid NOT NULL,
	"visit_id" uuid,
	"model_result_id" uuid,
	"outcome" "visit_outcome" NOT NULL,
	"reason" text,
	"imagery_before" date,
	"imagery_after" date,
	"eligibility_before" "procurement_eligibility",
	"confirmed_by" uuid,
	"closed_at" timestamp with time zone,
	CONSTRAINT "case_decisions_caseId_unique" UNIQUE("case_id"),
	CONSTRAINT "case_decision_has_evidence" CHECK ("case_decisions"."visit_id" is not null or nullif(btrim("case_decisions"."reason"), '') is not null),
	CONSTRAINT "case_decision_different_confirmer" CHECK ("case_decisions"."confirmed_by" <> "case_decisions"."created_by")
);
--> statement-breakpoint
CREATE TABLE "field_visits" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"provenance" "provenance" NOT NULL,
	"investigation_id" uuid NOT NULL,
	"visited_on" date NOT NULL,
	"notes" text NOT NULL,
	"outcome" "visit_outcome" NOT NULL,
	"photo_type" text,
	"photo" "bytea",
	CONSTRAINT "field_visit_photo_valid" CHECK (
    ("field_visits"."photo" is null and "field_visits"."photo_type" is null)
    or ("field_visits"."photo" is not null and "field_visits"."photo_type" is not null and "field_visits"."photo_type" in ('image/jpeg', 'image/png')
        and octet_length("field_visits"."photo") between 1 and 4000000)
  )
);
--> statement-breakpoint
ALTER TABLE "case_decisions" ADD CONSTRAINT "case_decisions_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "case_decisions" ADD CONSTRAINT "case_decisions_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "case_decisions" ADD CONSTRAINT "case_decisions_case_id_anomaly_cases_id_fk" FOREIGN KEY ("case_id") REFERENCES "public"."anomaly_cases"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "case_decisions" ADD CONSTRAINT "case_decisions_visit_id_field_visits_id_fk" FOREIGN KEY ("visit_id") REFERENCES "public"."field_visits"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "case_decisions" ADD CONSTRAINT "case_decisions_model_result_id_ml_analysis_results_id_fk" FOREIGN KEY ("model_result_id") REFERENCES "public"."ml_analysis_results"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "case_decisions" ADD CONSTRAINT "case_decisions_confirmed_by_users_id_fk" FOREIGN KEY ("confirmed_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "field_visits" ADD CONSTRAINT "field_visits_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "field_visits" ADD CONSTRAINT "field_visits_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "field_visits" ADD CONSTRAINT "field_visits_investigation_id_investigations_id_fk" FOREIGN KEY ("investigation_id") REFERENCES "public"."investigations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "case_decisions_organization_id_closed_at_index" ON "case_decisions" USING btree ("organization_id","closed_at");--> statement-breakpoint
CREATE INDEX "field_visits_organization_id_investigation_id_index" ON "field_visits" USING btree ("organization_id","investigation_id");
--> statement-breakpoint
CREATE FUNCTION "protect_procurement_policy"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD."key" = 'procurement' OR (TG_OP = 'UPDATE' AND NEW."key" = 'procurement') THEN
    RAISE EXCEPTION 'Procurement policy is append-only';
  END IF;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER "procurement_policy_append_only" BEFORE UPDATE OR DELETE ON "system_settings"
FOR EACH ROW EXECUTE FUNCTION "protect_procurement_policy"();
