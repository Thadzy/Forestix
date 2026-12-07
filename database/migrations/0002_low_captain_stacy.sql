ALTER TYPE "public"."transaction_status" ADD VALUE 'PENDING_APPROVAL';--> statement-breakpoint
ALTER TABLE "lot_transfers" ADD COLUMN "transaction_id" uuid;--> statement-breakpoint
ALTER TABLE "transactions" ADD COLUMN "document_number" text;--> statement-breakpoint
ALTER TABLE "transactions" ADD COLUMN "reason" text;--> statement-breakpoint
ALTER TABLE "transactions" ADD COLUMN "duplicate_decision" text;--> statement-breakpoint
ALTER TABLE "transactions" ADD COLUMN "approved_by" uuid;--> statement-breakpoint
ALTER TABLE "lot_transfers" ADD CONSTRAINT "lot_transfers_transaction_id_transactions_id_fk" FOREIGN KEY ("transaction_id") REFERENCES "public"."transactions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_approved_by_users_id_fk" FOREIGN KEY ("approved_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "lot_transfers_transaction_id_index" ON "lot_transfers" USING btree ("transaction_id");--> statement-breakpoint
CREATE TRIGGER "risk_assessments_append_only" BEFORE UPDATE OR DELETE ON "risk_assessments"
FOR EACH ROW EXECUTE FUNCTION "reject_append_only_mutation"();