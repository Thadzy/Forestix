CREATE TABLE "ledger_adjustment_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"provenance" "provenance" NOT NULL,
	"lot_id" uuid NOT NULL,
	"quantity_kg" numeric(14, 3) NOT NULL,
	"reason" text NOT NULL,
	"occurred_at" timestamp with time zone NOT NULL,
	"approved_by" uuid,
	"entry_id" uuid,
	CONSTRAINT "different_ledger_adjustment_approver" CHECK ("ledger_adjustment_requests"."approved_by" <> "ledger_adjustment_requests"."created_by")
);
--> statement-breakpoint
ALTER TABLE "user_roles" DROP CONSTRAINT "user_roles_role_roles_code_fk";--> statement-breakpoint
ALTER TABLE "roles" ALTER COLUMN "code" SET DATA TYPE text;--> statement-breakpoint
ALTER TABLE "user_roles" ALTER COLUMN "role" SET DATA TYPE text;--> statement-breakpoint
-- Preserve original assignments and provenance when several roles collapse into one.
INSERT INTO "audit_logs" ("organization_id", "actor_roles", "action", "entity", "entity_id", "before", "after", "provenance")
SELECT "organization_id", '[]'::jsonb, 'MAP_LEGACY_ROLE', 'user_roles', "id", to_jsonb(ur),
  jsonb_build_object('role', CASE WHEN role IN ('COMPLIANCE_OFFICER', 'REVIEWER') THEN 'OFFICER' ELSE 'MONITOR' END,
                     'legacy_role_provenance', r.provenance), ur.provenance
FROM "user_roles" ur JOIN "roles" r ON r.code = ur.role WHERE role <> 'ADMIN';--> statement-breakpoint
WITH ranked AS (
  SELECT id, row_number() OVER (PARTITION BY user_id,
    CASE WHEN role IN ('COMPLIANCE_OFFICER', 'REVIEWER') THEN 'OFFICER' ELSE 'MONITOR' END
    ORDER BY created_at, id) AS position
  FROM "user_roles" WHERE role <> 'ADMIN'
)
DELETE FROM "user_roles" USING ranked WHERE "user_roles".id = ranked.id AND ranked.position > 1;--> statement-breakpoint
UPDATE "user_roles" SET role = CASE WHEN role IN ('COMPLIANCE_OFFICER', 'REVIEWER') THEN 'OFFICER' ELSE 'MONITOR' END
WHERE role <> 'ADMIN';--> statement-breakpoint
INSERT INTO "roles" (code, provenance)
SELECT DISTINCT ON (mapped) mapped, provenance FROM (
  SELECT CASE WHEN code IN ('COMPLIANCE_OFFICER', 'REVIEWER') THEN 'OFFICER' ELSE 'MONITOR' END AS mapped, provenance
  FROM "roles" WHERE code <> 'ADMIN'
) legacy ORDER BY mapped, CASE WHEN provenance = 'USER' THEN 0 ELSE 1 END, provenance;--> statement-breakpoint
DELETE FROM "roles" WHERE code NOT IN ('ADMIN', 'OFFICER', 'MONITOR');--> statement-breakpoint
DROP TYPE "public"."role_code";--> statement-breakpoint
CREATE TYPE "public"."role_code" AS ENUM('ADMIN', 'OFFICER', 'MONITOR');--> statement-breakpoint
ALTER TABLE "roles" ALTER COLUMN "code" SET DATA TYPE "public"."role_code" USING "code"::"public"."role_code";--> statement-breakpoint
ALTER TABLE "user_roles" ALTER COLUMN "role" SET DATA TYPE "public"."role_code" USING "role"::"public"."role_code";--> statement-breakpoint
ALTER TABLE "user_roles" ADD CONSTRAINT "user_roles_role_roles_code_fk" FOREIGN KEY ("role") REFERENCES "public"."roles"("code");--> statement-breakpoint
ALTER TABLE "anomaly_cases" ADD COLUMN "confirmation_proposed_by" uuid;--> statement-breakpoint
ALTER TABLE "anomaly_cases" ADD COLUMN "confirmation_reason" text;--> statement-breakpoint
ALTER TABLE "anomaly_cases" ADD COLUMN "confirmed_by" uuid;--> statement-breakpoint
ALTER TABLE "ledger_adjustment_requests" ADD CONSTRAINT "ledger_adjustment_requests_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ledger_adjustment_requests" ADD CONSTRAINT "ledger_adjustment_requests_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ledger_adjustment_requests" ADD CONSTRAINT "ledger_adjustment_requests_lot_id_lots_id_fk" FOREIGN KEY ("lot_id") REFERENCES "public"."lots"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ledger_adjustment_requests" ADD CONSTRAINT "ledger_adjustment_requests_approved_by_users_id_fk" FOREIGN KEY ("approved_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ledger_adjustment_requests" ADD CONSTRAINT "ledger_adjustment_requests_entry_id_stock_ledger_id_fk" FOREIGN KEY ("entry_id") REFERENCES "public"."stock_ledger"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ledger_adjustment_requests_organization_id_lot_id_index" ON "ledger_adjustment_requests" USING btree ("organization_id","lot_id");--> statement-breakpoint
ALTER TABLE "anomaly_cases" ADD CONSTRAINT "anomaly_cases_confirmation_proposed_by_users_id_fk" FOREIGN KEY ("confirmation_proposed_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "anomaly_cases" ADD CONSTRAINT "anomaly_cases_confirmed_by_users_id_fk" FOREIGN KEY ("confirmed_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "anomaly_cases" ADD CONSTRAINT "different_case_confirmer" CHECK ("anomaly_cases"."confirmed_by" <> "anomaly_cases"."confirmation_proposed_by");
