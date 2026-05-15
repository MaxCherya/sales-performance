-- Pre-launch audit (perf): compound indexes for hot paths in coverage,
-- stats enrichment, and call-detail enrichment. Without these the planner
-- falls back to single-column indexes + heap-scan re-filter, which scales
-- linearly with table size; with them queries stay sub-millisecond at the
-- volumes we expect at launch (millions of activities, hundreds of thousands
-- of leads/opportunities).

-- DynamicsActivity ------------------------------------------------------------
CREATE INDEX "dynamics_activity_organization_id_regarding_object_id_idx"
  ON "dynamics_activity"("organization_id", "regarding_object_id");

CREATE INDEX "dynamics_activity_organization_id_modified_on_idx"
  ON "dynamics_activity"("organization_id", "modified_on");

CREATE INDEX "dynamics_activity_organization_id_regarding_object_type_sc_idx"
  ON "dynamics_activity"("organization_id", "regarding_object_type", "scheduled_start");

-- DynamicsOpportunity ---------------------------------------------------------
CREATE INDEX "dynamics_opportunity_organization_id_customer_id_state_code_idx"
  ON "dynamics_opportunity"("organization_id", "customer_id", "state_code");

CREATE INDEX "dynamics_opportunity_organization_id_state_code_estimated_v_idx"
  ON "dynamics_opportunity"("organization_id", "state_code", "estimated_value");

CREATE INDEX "dynamics_opportunity_organization_id_actual_close_date_idx"
  ON "dynamics_opportunity"("organization_id", "actual_close_date");

-- DynamicsLead ---------------------------------------------------------------
CREATE INDEX "dynamics_lead_organization_id_state_code_owner_system_user__idx"
  ON "dynamics_lead"("organization_id", "state_code", "owner_system_user_id");
