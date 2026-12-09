CREATE TRIGGER "stock_ledger_append_only" BEFORE UPDATE OR DELETE ON "stock_ledger"
FOR EACH ROW EXECUTE FUNCTION "reject_append_only_mutation"();
