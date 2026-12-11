ALTER TABLE "plots" ADD COLUMN "review_eligibility" "procurement_eligibility" DEFAULT 'PENDING_REVIEW' NOT NULL;--> statement-breakpoint
UPDATE "plots" SET "review_eligibility" = "procurement_eligibility";
