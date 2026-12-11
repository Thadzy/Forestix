ALTER TABLE "analysis_jobs" ADD CONSTRAINT "analysis_jobs_id_organization_id_key" UNIQUE("id","organization_id");
--> statement-breakpoint
ALTER TABLE "anomaly_cases" ADD CONSTRAINT "anomaly_cases_id_organization_id_key" UNIQUE("id","organization_id");
--> statement-breakpoint
ALTER TABLE "crop_seasons" ADD CONSTRAINT "crop_seasons_id_organization_id_key" UNIQUE("id","organization_id");
--> statement-breakpoint
ALTER TABLE "evidence_files" ADD CONSTRAINT "evidence_files_id_organization_id_key" UNIQUE("id","organization_id");
--> statement-breakpoint
ALTER TABLE "farmers" ADD CONSTRAINT "farmers_id_organization_id_key" UNIQUE("id","organization_id");
--> statement-breakpoint
ALTER TABLE "field_visits" ADD CONSTRAINT "field_visits_id_organization_id_key" UNIQUE("id","organization_id");
--> statement-breakpoint
ALTER TABLE "investigation_notes" ADD CONSTRAINT "investigation_notes_id_organization_id_key" UNIQUE("id","organization_id");
--> statement-breakpoint
ALTER TABLE "investigations" ADD CONSTRAINT "investigations_id_organization_id_key" UNIQUE("id","organization_id");
--> statement-breakpoint
ALTER TABLE "lots" ADD CONSTRAINT "lots_id_organization_id_key" UNIQUE("id","organization_id");
--> statement-breakpoint
ALTER TABLE "ml_analysis_results" ADD CONSTRAINT "ml_analysis_results_id_organization_id_key" UNIQUE("id","organization_id");
--> statement-breakpoint
ALTER TABLE "plots" ADD CONSTRAINT "plots_id_organization_id_key" UNIQUE("id","organization_id");
--> statement-breakpoint
ALTER TABLE "review_decisions" ADD CONSTRAINT "review_decisions_id_organization_id_key" UNIQUE("id","organization_id");
--> statement-breakpoint
ALTER TABLE "stock_ledger" ADD CONSTRAINT "stock_ledger_id_organization_id_key" UNIQUE("id","organization_id");
--> statement-breakpoint
ALTER TABLE "suppliers" ADD CONSTRAINT "suppliers_id_organization_id_key" UNIQUE("id","organization_id");
--> statement-breakpoint
ALTER TABLE "system_settings" ADD CONSTRAINT "system_settings_id_organization_id_key" UNIQUE("id","organization_id");
--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_id_organization_id_key" UNIQUE("id","organization_id");
--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_id_organization_id_key" UNIQUE("id","organization_id");
--> statement-breakpoint
ALTER TABLE "vehicles" ADD CONSTRAINT "vehicles_id_organization_id_key" UNIQUE("id","organization_id");
--> statement-breakpoint
ALTER TABLE "analysis_jobs" DROP CONSTRAINT "analysis_jobs_created_by_users_id_fk";
--> statement-breakpoint
ALTER TABLE "analysis_jobs" DROP CONSTRAINT "analysis_jobs_plot_id_plots_id_fk";
--> statement-breakpoint
ALTER TABLE "anomaly_cases" DROP CONSTRAINT "anomaly_cases_created_by_users_id_fk";
--> statement-breakpoint
ALTER TABLE "anomaly_cases" DROP CONSTRAINT "anomaly_cases_plot_id_plots_id_fk";
--> statement-breakpoint
ALTER TABLE "anomaly_cases" DROP CONSTRAINT "anomaly_cases_season_id_crop_seasons_id_fk";
--> statement-breakpoint
ALTER TABLE "anomaly_cases" DROP CONSTRAINT "anomaly_cases_assignee_id_users_id_fk";
--> statement-breakpoint
ALTER TABLE "anomaly_cases" DROP CONSTRAINT "anomaly_cases_confirmation_proposed_by_users_id_fk";
--> statement-breakpoint
ALTER TABLE "anomaly_cases" DROP CONSTRAINT "anomaly_cases_confirmed_by_users_id_fk";
--> statement-breakpoint
ALTER TABLE "appeals" DROP CONSTRAINT "appeals_created_by_users_id_fk";
--> statement-breakpoint
ALTER TABLE "appeals" DROP CONSTRAINT "appeals_decision_id_review_decisions_id_fk";
--> statement-breakpoint
ALTER TABLE "attachments" DROP CONSTRAINT "attachments_created_by_users_id_fk";
--> statement-breakpoint
ALTER TABLE "attachments" DROP CONSTRAINT "attachments_investigation_id_investigations_id_fk";
--> statement-breakpoint
ALTER TABLE "attachments" DROP CONSTRAINT "attachments_note_id_investigation_notes_id_fk";
--> statement-breakpoint
ALTER TABLE "audit_logs" DROP CONSTRAINT "audit_logs_actor_id_users_id_fk";
--> statement-breakpoint
ALTER TABLE "case_decisions" DROP CONSTRAINT "case_decisions_created_by_users_id_fk";
--> statement-breakpoint
ALTER TABLE "case_decisions" DROP CONSTRAINT "case_decisions_case_id_anomaly_cases_id_fk";
--> statement-breakpoint
ALTER TABLE "case_decisions" DROP CONSTRAINT "case_decisions_visit_id_field_visits_id_fk";
--> statement-breakpoint
ALTER TABLE "case_decisions" DROP CONSTRAINT "case_decisions_model_result_id_ml_analysis_results_id_fk";
--> statement-breakpoint
ALTER TABLE "case_decisions" DROP CONSTRAINT "case_decisions_confirmed_by_users_id_fk";
--> statement-breakpoint
ALTER TABLE "crop_seasons" DROP CONSTRAINT "crop_seasons_created_by_users_id_fk";
--> statement-breakpoint
ALTER TABLE "evidence_files" DROP CONSTRAINT "evidence_files_created_by_users_id_fk";
--> statement-breakpoint
ALTER TABLE "evidence_files" DROP CONSTRAINT "evidence_files_plot_id_plots_id_fk";
--> statement-breakpoint
ALTER TABLE "factory_intakes" DROP CONSTRAINT "factory_intakes_created_by_users_id_fk";
--> statement-breakpoint
ALTER TABLE "factory_intakes" DROP CONSTRAINT "factory_intakes_transaction_id_transactions_id_fk";
--> statement-breakpoint
ALTER TABLE "factory_intakes" DROP CONSTRAINT "factory_intakes_factory_id_suppliers_id_fk";
--> statement-breakpoint
ALTER TABLE "factory_intakes" DROP CONSTRAINT "factory_intakes_lot_id_lots_id_fk";
--> statement-breakpoint
ALTER TABLE "farmers" DROP CONSTRAINT "farmers_created_by_users_id_fk";
--> statement-breakpoint
ALTER TABLE "farmers" DROP CONSTRAINT "farmers_supplier_id_suppliers_id_fk";
--> statement-breakpoint
ALTER TABLE "field_visits" DROP CONSTRAINT "field_visits_created_by_users_id_fk";
--> statement-breakpoint
ALTER TABLE "field_visits" DROP CONSTRAINT "field_visits_investigation_id_investigations_id_fk";
--> statement-breakpoint
ALTER TABLE "ground_truth_labels" DROP CONSTRAINT "ground_truth_labels_created_by_users_id_fk";
--> statement-breakpoint
ALTER TABLE "ground_truth_labels" DROP CONSTRAINT "ground_truth_labels_plot_id_plots_id_fk";
--> statement-breakpoint
ALTER TABLE "ground_truth_labels" DROP CONSTRAINT "ground_truth_labels_transaction_id_transactions_id_fk";
--> statement-breakpoint
ALTER TABLE "ground_truth_labels" DROP CONSTRAINT "ground_truth_labels_season_id_crop_seasons_id_fk";
--> statement-breakpoint
ALTER TABLE "import_jobs" DROP CONSTRAINT "import_jobs_created_by_users_id_fk";
--> statement-breakpoint
ALTER TABLE "investigation_notes" DROP CONSTRAINT "investigation_notes_created_by_users_id_fk";
--> statement-breakpoint
ALTER TABLE "investigation_notes" DROP CONSTRAINT "investigation_notes_investigation_id_investigations_id_fk";
--> statement-breakpoint
ALTER TABLE "investigations" DROP CONSTRAINT "investigations_created_by_users_id_fk";
--> statement-breakpoint
ALTER TABLE "investigations" DROP CONSTRAINT "investigations_case_id_anomaly_cases_id_fk";
--> statement-breakpoint
ALTER TABLE "investigations" DROP CONSTRAINT "investigations_investigator_id_users_id_fk";
--> statement-breakpoint
ALTER TABLE "ledger_adjustment_requests" DROP CONSTRAINT "ledger_adjustment_requests_created_by_users_id_fk";
--> statement-breakpoint
ALTER TABLE "ledger_adjustment_requests" DROP CONSTRAINT "ledger_adjustment_requests_lot_id_lots_id_fk";
--> statement-breakpoint
ALTER TABLE "ledger_adjustment_requests" DROP CONSTRAINT "ledger_adjustment_requests_approved_by_users_id_fk";
--> statement-breakpoint
ALTER TABLE "ledger_adjustment_requests" DROP CONSTRAINT "ledger_adjustment_requests_entry_id_stock_ledger_id_fk";
--> statement-breakpoint
ALTER TABLE "lot_transfers" DROP CONSTRAINT "lot_transfers_created_by_users_id_fk";
--> statement-breakpoint
ALTER TABLE "lot_transfers" DROP CONSTRAINT "lot_transfers_transaction_id_transactions_id_fk";
--> statement-breakpoint
ALTER TABLE "lot_transfers" DROP CONSTRAINT "lot_transfers_parent_lot_id_lots_id_fk";
--> statement-breakpoint
ALTER TABLE "lot_transfers" DROP CONSTRAINT "lot_transfers_child_lot_id_lots_id_fk";
--> statement-breakpoint
ALTER TABLE "lots" DROP CONSTRAINT "lots_created_by_users_id_fk";
--> statement-breakpoint
ALTER TABLE "lots" DROP CONSTRAINT "lots_holder_id_suppliers_id_fk";
--> statement-breakpoint
ALTER TABLE "lots" DROP CONSTRAINT "lots_season_id_crop_seasons_id_fk";
--> statement-breakpoint
ALTER TABLE "ml_analysis_results" DROP CONSTRAINT "ml_analysis_results_created_by_users_id_fk";
--> statement-breakpoint
ALTER TABLE "ml_analysis_results" DROP CONSTRAINT "ml_analysis_results_plot_id_plots_id_fk";
--> statement-breakpoint
ALTER TABLE "ml_analysis_results" DROP CONSTRAINT "ml_analysis_results_job_id_analysis_jobs_id_fk";
--> statement-breakpoint
ALTER TABLE "ml_analysis_results" DROP CONSTRAINT "ml_analysis_results_evidence_id_evidence_files_id_fk";
--> statement-breakpoint
ALTER TABLE "plot_versions" DROP CONSTRAINT "plot_versions_created_by_users_id_fk";
--> statement-breakpoint
ALTER TABLE "plot_versions" DROP CONSTRAINT "plot_versions_plot_id_plots_id_fk";
--> statement-breakpoint
ALTER TABLE "plot_versions" DROP CONSTRAINT "plot_versions_changed_by_users_id_fk";
--> statement-breakpoint
ALTER TABLE "plots" DROP CONSTRAINT "plots_created_by_users_id_fk";
--> statement-breakpoint
ALTER TABLE "plots" DROP CONSTRAINT "plots_farmer_id_farmers_id_fk";
--> statement-breakpoint
ALTER TABLE "review_decisions" DROP CONSTRAINT "review_decisions_created_by_users_id_fk";
--> statement-breakpoint
ALTER TABLE "review_decisions" DROP CONSTRAINT "review_decisions_plot_id_plots_id_fk";
--> statement-breakpoint
ALTER TABLE "review_decisions" DROP CONSTRAINT "review_decisions_investigation_id_investigations_id_fk";
--> statement-breakpoint
ALTER TABLE "review_decisions" DROP CONSTRAINT "review_decisions_decided_by_users_id_fk";
--> statement-breakpoint
ALTER TABLE "review_decisions" DROP CONSTRAINT "review_decisions_approved_by_users_id_fk";
--> statement-breakpoint
ALTER TABLE "risk_assessments" DROP CONSTRAINT "risk_assessments_created_by_users_id_fk";
--> statement-breakpoint
ALTER TABLE "risk_assessments" DROP CONSTRAINT "risk_assessments_plot_id_plots_id_fk";
--> statement-breakpoint
ALTER TABLE "risk_assessments" DROP CONSTRAINT "risk_assessments_season_id_crop_seasons_id_fk";
--> statement-breakpoint
ALTER TABLE "sessions" DROP CONSTRAINT "sessions_created_by_users_id_fk";
--> statement-breakpoint
ALTER TABLE "sessions" DROP CONSTRAINT "sessions_user_id_users_id_fk";
--> statement-breakpoint
ALTER TABLE "stock_ledger" DROP CONSTRAINT "stock_ledger_created_by_users_id_fk";
--> statement-breakpoint
ALTER TABLE "stock_ledger" DROP CONSTRAINT "stock_ledger_holder_id_suppliers_id_fk";
--> statement-breakpoint
ALTER TABLE "stock_ledger" DROP CONSTRAINT "stock_ledger_lot_id_lots_id_fk";
--> statement-breakpoint
ALTER TABLE "stock_ledger" DROP CONSTRAINT "stock_ledger_season_id_crop_seasons_id_fk";
--> statement-breakpoint
ALTER TABLE "stock_ledger" DROP CONSTRAINT "stock_ledger_transaction_id_transactions_id_fk";
--> statement-breakpoint
ALTER TABLE "stock_ledger" DROP CONSTRAINT "stock_ledger_approver_id_users_id_fk";
--> statement-breakpoint
ALTER TABLE "suppliers" DROP CONSTRAINT "suppliers_created_by_users_id_fk";
--> statement-breakpoint
ALTER TABLE "suppliers" DROP CONSTRAINT "suppliers_parent_supplier_id_suppliers_id_fk";
--> statement-breakpoint
ALTER TABLE "system_settings" DROP CONSTRAINT "system_settings_created_by_users_id_fk";
--> statement-breakpoint
ALTER TABLE "transactions" DROP CONSTRAINT "transactions_created_by_users_id_fk";
--> statement-breakpoint
ALTER TABLE "transactions" DROP CONSTRAINT "transactions_ref_transaction_id_transactions_id_fk";
--> statement-breakpoint
ALTER TABLE "transactions" DROP CONSTRAINT "transactions_approved_by_users_id_fk";
--> statement-breakpoint
ALTER TABLE "transactions" DROP CONSTRAINT "transactions_supplier_id_suppliers_id_fk";
--> statement-breakpoint
ALTER TABLE "transactions" DROP CONSTRAINT "transactions_counterparty_id_suppliers_id_fk";
--> statement-breakpoint
ALTER TABLE "transactions" DROP CONSTRAINT "transactions_source_plot_id_plots_id_fk";
--> statement-breakpoint
ALTER TABLE "transactions" DROP CONSTRAINT "transactions_lot_id_lots_id_fk";
--> statement-breakpoint
ALTER TABLE "transactions" DROP CONSTRAINT "transactions_vehicle_id_vehicles_id_fk";
--> statement-breakpoint
ALTER TABLE "transactions" DROP CONSTRAINT "transactions_season_id_crop_seasons_id_fk";
--> statement-breakpoint
ALTER TABLE "user_roles" DROP CONSTRAINT "user_roles_created_by_users_id_fk";
--> statement-breakpoint
ALTER TABLE "user_roles" DROP CONSTRAINT "user_roles_user_id_users_id_fk";
--> statement-breakpoint
ALTER TABLE "users" DROP CONSTRAINT "users_created_by_users_id_fk";
--> statement-breakpoint
ALTER TABLE "users" DROP CONSTRAINT "users_supplier_id_suppliers_id_fk";
--> statement-breakpoint
ALTER TABLE "validation_runs" DROP CONSTRAINT "validation_runs_created_by_users_id_fk";
--> statement-breakpoint
ALTER TABLE "vehicles" DROP CONSTRAINT "vehicles_created_by_users_id_fk";
--> statement-breakpoint
ALTER TABLE "vehicles" DROP CONSTRAINT "vehicles_supplier_id_suppliers_id_fk";
--> statement-breakpoint
ALTER TABLE "yield_quotas" DROP CONSTRAINT "yield_quotas_created_by_users_id_fk";
--> statement-breakpoint
ALTER TABLE "yield_quotas" DROP CONSTRAINT "yield_quotas_plot_id_plots_id_fk";
--> statement-breakpoint
ALTER TABLE "yield_quotas" DROP CONSTRAINT "yield_quotas_season_id_crop_seasons_id_fk";
--> statement-breakpoint
ALTER TABLE "yield_quotas" DROP CONSTRAINT "yield_quotas_policy_id_system_settings_id_fk";
--> statement-breakpoint
ALTER TABLE "analysis_jobs" ADD CONSTRAINT "analysis_jobs_created_by_org_fk" FOREIGN KEY ("created_by","organization_id") REFERENCES "public"."users"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "analysis_jobs" ADD CONSTRAINT "analysis_jobs_plot_id_org_fk" FOREIGN KEY ("plot_id","organization_id") REFERENCES "public"."plots"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "anomaly_cases" ADD CONSTRAINT "anomaly_cases_assignee_id_org_fk" FOREIGN KEY ("assignee_id","organization_id") REFERENCES "public"."users"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "anomaly_cases" ADD CONSTRAINT "anomaly_cases_confirmation_proposed_by_org_fk" FOREIGN KEY ("confirmation_proposed_by","organization_id") REFERENCES "public"."users"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "anomaly_cases" ADD CONSTRAINT "anomaly_cases_confirmed_by_org_fk" FOREIGN KEY ("confirmed_by","organization_id") REFERENCES "public"."users"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "anomaly_cases" ADD CONSTRAINT "anomaly_cases_created_by_org_fk" FOREIGN KEY ("created_by","organization_id") REFERENCES "public"."users"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "anomaly_cases" ADD CONSTRAINT "anomaly_cases_plot_id_org_fk" FOREIGN KEY ("plot_id","organization_id") REFERENCES "public"."plots"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "anomaly_cases" ADD CONSTRAINT "anomaly_cases_season_id_org_fk" FOREIGN KEY ("season_id","organization_id") REFERENCES "public"."crop_seasons"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "appeals" ADD CONSTRAINT "appeals_created_by_org_fk" FOREIGN KEY ("created_by","organization_id") REFERENCES "public"."users"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "appeals" ADD CONSTRAINT "appeals_decision_id_org_fk" FOREIGN KEY ("decision_id","organization_id") REFERENCES "public"."review_decisions"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "attachments" ADD CONSTRAINT "attachments_created_by_org_fk" FOREIGN KEY ("created_by","organization_id") REFERENCES "public"."users"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "attachments" ADD CONSTRAINT "attachments_investigation_id_org_fk" FOREIGN KEY ("investigation_id","organization_id") REFERENCES "public"."investigations"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "attachments" ADD CONSTRAINT "attachments_note_id_org_fk" FOREIGN KEY ("note_id","organization_id") REFERENCES "public"."investigation_notes"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_actor_id_org_fk" FOREIGN KEY ("actor_id","organization_id") REFERENCES "public"."users"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "case_decisions" ADD CONSTRAINT "case_decisions_case_id_org_fk" FOREIGN KEY ("case_id","organization_id") REFERENCES "public"."anomaly_cases"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "case_decisions" ADD CONSTRAINT "case_decisions_confirmed_by_org_fk" FOREIGN KEY ("confirmed_by","organization_id") REFERENCES "public"."users"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "case_decisions" ADD CONSTRAINT "case_decisions_created_by_org_fk" FOREIGN KEY ("created_by","organization_id") REFERENCES "public"."users"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "case_decisions" ADD CONSTRAINT "case_decisions_model_result_id_org_fk" FOREIGN KEY ("model_result_id","organization_id") REFERENCES "public"."ml_analysis_results"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "case_decisions" ADD CONSTRAINT "case_decisions_visit_id_org_fk" FOREIGN KEY ("visit_id","organization_id") REFERENCES "public"."field_visits"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "crop_seasons" ADD CONSTRAINT "crop_seasons_created_by_org_fk" FOREIGN KEY ("created_by","organization_id") REFERENCES "public"."users"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "evidence_files" ADD CONSTRAINT "evidence_files_created_by_org_fk" FOREIGN KEY ("created_by","organization_id") REFERENCES "public"."users"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "evidence_files" ADD CONSTRAINT "evidence_files_plot_id_org_fk" FOREIGN KEY ("plot_id","organization_id") REFERENCES "public"."plots"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "factory_intakes" ADD CONSTRAINT "factory_intakes_created_by_org_fk" FOREIGN KEY ("created_by","organization_id") REFERENCES "public"."users"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "factory_intakes" ADD CONSTRAINT "factory_intakes_factory_id_org_fk" FOREIGN KEY ("factory_id","organization_id") REFERENCES "public"."suppliers"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "factory_intakes" ADD CONSTRAINT "factory_intakes_lot_id_org_fk" FOREIGN KEY ("lot_id","organization_id") REFERENCES "public"."lots"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "factory_intakes" ADD CONSTRAINT "factory_intakes_transaction_id_org_fk" FOREIGN KEY ("transaction_id","organization_id") REFERENCES "public"."transactions"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "farmers" ADD CONSTRAINT "farmers_created_by_org_fk" FOREIGN KEY ("created_by","organization_id") REFERENCES "public"."users"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "farmers" ADD CONSTRAINT "farmers_supplier_id_org_fk" FOREIGN KEY ("supplier_id","organization_id") REFERENCES "public"."suppliers"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "field_visits" ADD CONSTRAINT "field_visits_created_by_org_fk" FOREIGN KEY ("created_by","organization_id") REFERENCES "public"."users"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "field_visits" ADD CONSTRAINT "field_visits_investigation_id_org_fk" FOREIGN KEY ("investigation_id","organization_id") REFERENCES "public"."investigations"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "ground_truth_labels" ADD CONSTRAINT "ground_truth_labels_created_by_org_fk" FOREIGN KEY ("created_by","organization_id") REFERENCES "public"."users"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "ground_truth_labels" ADD CONSTRAINT "ground_truth_labels_plot_id_org_fk" FOREIGN KEY ("plot_id","organization_id") REFERENCES "public"."plots"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "ground_truth_labels" ADD CONSTRAINT "ground_truth_labels_season_id_org_fk" FOREIGN KEY ("season_id","organization_id") REFERENCES "public"."crop_seasons"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "ground_truth_labels" ADD CONSTRAINT "ground_truth_labels_transaction_id_org_fk" FOREIGN KEY ("transaction_id","organization_id") REFERENCES "public"."transactions"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "import_jobs" ADD CONSTRAINT "import_jobs_created_by_org_fk" FOREIGN KEY ("created_by","organization_id") REFERENCES "public"."users"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "investigation_notes" ADD CONSTRAINT "investigation_notes_created_by_org_fk" FOREIGN KEY ("created_by","organization_id") REFERENCES "public"."users"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "investigation_notes" ADD CONSTRAINT "investigation_notes_investigation_id_org_fk" FOREIGN KEY ("investigation_id","organization_id") REFERENCES "public"."investigations"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "investigations" ADD CONSTRAINT "investigations_case_id_org_fk" FOREIGN KEY ("case_id","organization_id") REFERENCES "public"."anomaly_cases"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "investigations" ADD CONSTRAINT "investigations_created_by_org_fk" FOREIGN KEY ("created_by","organization_id") REFERENCES "public"."users"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "investigations" ADD CONSTRAINT "investigations_investigator_id_org_fk" FOREIGN KEY ("investigator_id","organization_id") REFERENCES "public"."users"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "ledger_adjustment_requests" ADD CONSTRAINT "ledger_adjustment_requests_approved_by_org_fk" FOREIGN KEY ("approved_by","organization_id") REFERENCES "public"."users"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "ledger_adjustment_requests" ADD CONSTRAINT "ledger_adjustment_requests_created_by_org_fk" FOREIGN KEY ("created_by","organization_id") REFERENCES "public"."users"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "ledger_adjustment_requests" ADD CONSTRAINT "ledger_adjustment_requests_entry_id_org_fk" FOREIGN KEY ("entry_id","organization_id") REFERENCES "public"."stock_ledger"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "ledger_adjustment_requests" ADD CONSTRAINT "ledger_adjustment_requests_lot_id_org_fk" FOREIGN KEY ("lot_id","organization_id") REFERENCES "public"."lots"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "lot_transfers" ADD CONSTRAINT "lot_transfers_child_lot_id_org_fk" FOREIGN KEY ("child_lot_id","organization_id") REFERENCES "public"."lots"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "lot_transfers" ADD CONSTRAINT "lot_transfers_created_by_org_fk" FOREIGN KEY ("created_by","organization_id") REFERENCES "public"."users"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "lot_transfers" ADD CONSTRAINT "lot_transfers_parent_lot_id_org_fk" FOREIGN KEY ("parent_lot_id","organization_id") REFERENCES "public"."lots"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "lot_transfers" ADD CONSTRAINT "lot_transfers_transaction_id_org_fk" FOREIGN KEY ("transaction_id","organization_id") REFERENCES "public"."transactions"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "lots" ADD CONSTRAINT "lots_created_by_org_fk" FOREIGN KEY ("created_by","organization_id") REFERENCES "public"."users"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "lots" ADD CONSTRAINT "lots_holder_id_org_fk" FOREIGN KEY ("holder_id","organization_id") REFERENCES "public"."suppliers"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "lots" ADD CONSTRAINT "lots_season_id_org_fk" FOREIGN KEY ("season_id","organization_id") REFERENCES "public"."crop_seasons"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "ml_analysis_results" ADD CONSTRAINT "ml_analysis_results_created_by_org_fk" FOREIGN KEY ("created_by","organization_id") REFERENCES "public"."users"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "ml_analysis_results" ADD CONSTRAINT "ml_analysis_results_evidence_id_org_fk" FOREIGN KEY ("evidence_id","organization_id") REFERENCES "public"."evidence_files"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "ml_analysis_results" ADD CONSTRAINT "ml_analysis_results_job_id_org_fk" FOREIGN KEY ("job_id","organization_id") REFERENCES "public"."analysis_jobs"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "ml_analysis_results" ADD CONSTRAINT "ml_analysis_results_plot_id_org_fk" FOREIGN KEY ("plot_id","organization_id") REFERENCES "public"."plots"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "plot_versions" ADD CONSTRAINT "plot_versions_changed_by_org_fk" FOREIGN KEY ("changed_by","organization_id") REFERENCES "public"."users"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "plot_versions" ADD CONSTRAINT "plot_versions_created_by_org_fk" FOREIGN KEY ("created_by","organization_id") REFERENCES "public"."users"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "plot_versions" ADD CONSTRAINT "plot_versions_plot_id_org_fk" FOREIGN KEY ("plot_id","organization_id") REFERENCES "public"."plots"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "plots" ADD CONSTRAINT "plots_created_by_org_fk" FOREIGN KEY ("created_by","organization_id") REFERENCES "public"."users"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "plots" ADD CONSTRAINT "plots_farmer_id_org_fk" FOREIGN KEY ("farmer_id","organization_id") REFERENCES "public"."farmers"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "review_decisions" ADD CONSTRAINT "review_decisions_approved_by_org_fk" FOREIGN KEY ("approved_by","organization_id") REFERENCES "public"."users"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "review_decisions" ADD CONSTRAINT "review_decisions_created_by_org_fk" FOREIGN KEY ("created_by","organization_id") REFERENCES "public"."users"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "review_decisions" ADD CONSTRAINT "review_decisions_decided_by_org_fk" FOREIGN KEY ("decided_by","organization_id") REFERENCES "public"."users"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "review_decisions" ADD CONSTRAINT "review_decisions_investigation_id_org_fk" FOREIGN KEY ("investigation_id","organization_id") REFERENCES "public"."investigations"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "review_decisions" ADD CONSTRAINT "review_decisions_plot_id_org_fk" FOREIGN KEY ("plot_id","organization_id") REFERENCES "public"."plots"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "risk_assessments" ADD CONSTRAINT "risk_assessments_created_by_org_fk" FOREIGN KEY ("created_by","organization_id") REFERENCES "public"."users"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "risk_assessments" ADD CONSTRAINT "risk_assessments_plot_id_org_fk" FOREIGN KEY ("plot_id","organization_id") REFERENCES "public"."plots"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "risk_assessments" ADD CONSTRAINT "risk_assessments_season_id_org_fk" FOREIGN KEY ("season_id","organization_id") REFERENCES "public"."crop_seasons"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_created_by_org_fk" FOREIGN KEY ("created_by","organization_id") REFERENCES "public"."users"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_user_id_org_fk" FOREIGN KEY ("user_id","organization_id") REFERENCES "public"."users"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "stock_ledger" ADD CONSTRAINT "stock_ledger_approver_id_org_fk" FOREIGN KEY ("approver_id","organization_id") REFERENCES "public"."users"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "stock_ledger" ADD CONSTRAINT "stock_ledger_created_by_org_fk" FOREIGN KEY ("created_by","organization_id") REFERENCES "public"."users"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "stock_ledger" ADD CONSTRAINT "stock_ledger_holder_id_org_fk" FOREIGN KEY ("holder_id","organization_id") REFERENCES "public"."suppliers"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "stock_ledger" ADD CONSTRAINT "stock_ledger_lot_id_org_fk" FOREIGN KEY ("lot_id","organization_id") REFERENCES "public"."lots"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "stock_ledger" ADD CONSTRAINT "stock_ledger_season_id_org_fk" FOREIGN KEY ("season_id","organization_id") REFERENCES "public"."crop_seasons"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "stock_ledger" ADD CONSTRAINT "stock_ledger_transaction_id_org_fk" FOREIGN KEY ("transaction_id","organization_id") REFERENCES "public"."transactions"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "suppliers" ADD CONSTRAINT "suppliers_created_by_org_fk" FOREIGN KEY ("created_by","organization_id") REFERENCES "public"."users"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "suppliers" ADD CONSTRAINT "suppliers_parent_supplier_id_org_fk" FOREIGN KEY ("parent_supplier_id","organization_id") REFERENCES "public"."suppliers"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "system_settings" ADD CONSTRAINT "system_settings_created_by_org_fk" FOREIGN KEY ("created_by","organization_id") REFERENCES "public"."users"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_approved_by_org_fk" FOREIGN KEY ("approved_by","organization_id") REFERENCES "public"."users"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_counterparty_id_org_fk" FOREIGN KEY ("counterparty_id","organization_id") REFERENCES "public"."suppliers"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_created_by_org_fk" FOREIGN KEY ("created_by","organization_id") REFERENCES "public"."users"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_lot_id_org_fk" FOREIGN KEY ("lot_id","organization_id") REFERENCES "public"."lots"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_ref_transaction_id_org_fk" FOREIGN KEY ("ref_transaction_id","organization_id") REFERENCES "public"."transactions"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_season_id_org_fk" FOREIGN KEY ("season_id","organization_id") REFERENCES "public"."crop_seasons"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_source_plot_id_org_fk" FOREIGN KEY ("source_plot_id","organization_id") REFERENCES "public"."plots"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_supplier_id_org_fk" FOREIGN KEY ("supplier_id","organization_id") REFERENCES "public"."suppliers"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_vehicle_id_org_fk" FOREIGN KEY ("vehicle_id","organization_id") REFERENCES "public"."vehicles"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "user_roles" ADD CONSTRAINT "user_roles_created_by_org_fk" FOREIGN KEY ("created_by","organization_id") REFERENCES "public"."users"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "user_roles" ADD CONSTRAINT "user_roles_user_id_org_fk" FOREIGN KEY ("user_id","organization_id") REFERENCES "public"."users"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_created_by_org_fk" FOREIGN KEY ("created_by","organization_id") REFERENCES "public"."users"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_supplier_id_org_fk" FOREIGN KEY ("supplier_id","organization_id") REFERENCES "public"."suppliers"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "validation_runs" ADD CONSTRAINT "validation_runs_created_by_org_fk" FOREIGN KEY ("created_by","organization_id") REFERENCES "public"."users"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "vehicles" ADD CONSTRAINT "vehicles_created_by_org_fk" FOREIGN KEY ("created_by","organization_id") REFERENCES "public"."users"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "vehicles" ADD CONSTRAINT "vehicles_supplier_id_org_fk" FOREIGN KEY ("supplier_id","organization_id") REFERENCES "public"."suppliers"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "yield_quotas" ADD CONSTRAINT "yield_quotas_created_by_org_fk" FOREIGN KEY ("created_by","organization_id") REFERENCES "public"."users"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "yield_quotas" ADD CONSTRAINT "yield_quotas_plot_id_org_fk" FOREIGN KEY ("plot_id","organization_id") REFERENCES "public"."plots"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "yield_quotas" ADD CONSTRAINT "yield_quotas_policy_id_org_fk" FOREIGN KEY ("policy_id","organization_id") REFERENCES "public"."system_settings"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "yield_quotas" ADD CONSTRAINT "yield_quotas_season_id_org_fk" FOREIGN KEY ("season_id","organization_id") REFERENCES "public"."crop_seasons"("id","organization_id") ON DELETE no action ON UPDATE no action;
