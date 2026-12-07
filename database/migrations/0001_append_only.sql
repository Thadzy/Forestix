CREATE FUNCTION "reject_append_only_mutation"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Table % is append-only', TG_TABLE_NAME;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER "ml_analysis_results_append_only" BEFORE UPDATE OR DELETE ON "ml_analysis_results"
FOR EACH ROW EXECUTE FUNCTION "reject_append_only_mutation"();
--> statement-breakpoint
CREATE TRIGGER "audit_logs_append_only" BEFORE UPDATE OR DELETE ON "audit_logs"
FOR EACH ROW EXECUTE FUNCTION "reject_append_only_mutation"();
