ALTER TYPE "public"."anomaly_type" ADD VALUE 'SALES_ON_INELIGIBLE_PLOT';--> statement-breakpoint
ALTER TYPE "public"."anomaly_type" ADD VALUE 'MODEL_REVIEW_REQUIRED';--> statement-breakpoint
ALTER TYPE "public"."label_type" ADD VALUE 'SALES_ON_INELIGIBLE_PLOT';--> statement-breakpoint
ALTER TABLE "validation_runs" ADD COLUMN "rng_seed" integer;--> statement-breakpoint
ALTER TABLE "validation_runs" ADD COLUMN "batch_id" uuid;--> statement-breakpoint
CREATE INDEX "validation_runs_organization_id_batch_id_rng_seed_index" ON "validation_runs" USING btree ("organization_id","batch_id","rng_seed");