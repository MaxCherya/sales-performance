-- AlterEnum
ALTER TYPE "integration_provider" ADD VALUE 'MICROSOFT';

-- CreateTable
CREATE TABLE "microsoft_user" (
    "id" TEXT NOT NULL,
    "organization_id" TEXT NOT NULL,
    "ms_object_id" TEXT NOT NULL,
    "upn" TEXT NOT NULL,
    "display_name" TEXT NOT NULL,
    "mail" TEXT,
    "is_enabled" BOOLEAN NOT NULL DEFAULT true,
    "job_title" TEXT,
    "synced_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "microsoft_user_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "microsoft_meeting" (
    "id" TEXT NOT NULL,
    "organization_id" TEXT NOT NULL,
    "organizer_object_id" TEXT NOT NULL,
    "organizer_upn" TEXT NOT NULL,
    "graph_event_id" TEXT NOT NULL,
    "subject" TEXT,
    "start_time" TIMESTAMP(3) NOT NULL,
    "end_time" TIMESTAMP(3) NOT NULL,
    "duration_minutes" INTEGER NOT NULL,
    "attendee_count" INTEGER NOT NULL DEFAULT 0,
    "is_online_meeting" BOOLEAN NOT NULL DEFAULT true,
    "synced_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "microsoft_meeting_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "microsoft_email_daily" (
    "id" TEXT NOT NULL,
    "organization_id" TEXT NOT NULL,
    "user_object_id" TEXT,
    "user_upn" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "sent_count" INTEGER NOT NULL DEFAULT 0,
    "received_count" INTEGER NOT NULL DEFAULT 0,
    "source" TEXT NOT NULL DEFAULT 'reports',
    "synced_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "microsoft_email_daily_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "dynamics_activity" (
    "id" TEXT NOT NULL,
    "organization_id" TEXT NOT NULL,
    "dynamics_activity_id" TEXT NOT NULL,
    "activity_type_code" TEXT NOT NULL,
    "subject" TEXT,
    "owner_system_user_id" TEXT,
    "owner_email" TEXT,
    "scheduled_start" TIMESTAMP(3),
    "scheduled_end" TIMESTAMP(3),
    "actual_duration_minutes" INTEGER,
    "status_code" INTEGER,
    "state_code" INTEGER,
    "regarding_object_id" TEXT,
    "regarding_object_type" TEXT,
    "modified_on" TIMESTAMP(3),
    "synced_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "dynamics_activity_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "dynamics_opportunity" (
    "id" TEXT NOT NULL,
    "organization_id" TEXT NOT NULL,
    "dynamics_opportunity_id" TEXT NOT NULL,
    "name" TEXT,
    "state_code" INTEGER NOT NULL,
    "status_code" INTEGER,
    "estimated_value" DOUBLE PRECISION,
    "actual_value" DOUBLE PRECISION,
    "owner_system_user_id" TEXT,
    "owner_email" TEXT,
    "customer_id" TEXT,
    "customer_type" TEXT,
    "customer_name" TEXT,
    "created_on" TIMESTAMP(3),
    "actual_close_date" TIMESTAMP(3),
    "estimated_close_date" TIMESTAMP(3),
    "modified_on" TIMESTAMP(3),
    "synced_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "dynamics_opportunity_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "dynamics_contact" (
    "id" TEXT NOT NULL,
    "organization_id" TEXT NOT NULL,
    "dynamics_contact_id" TEXT NOT NULL,
    "first_name" TEXT,
    "last_name" TEXT,
    "full_name" TEXT,
    "email" TEXT,
    "telephone1" TEXT,
    "telephone2" TEXT,
    "mobile_phone" TEXT,
    "parent_account_id" TEXT,
    "parent_account_name" TEXT,
    "modified_on" TIMESTAMP(3),
    "synced_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "dynamics_contact_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "dynamics_account" (
    "id" TEXT NOT NULL,
    "organization_id" TEXT NOT NULL,
    "dynamics_account_id" TEXT NOT NULL,
    "name" TEXT,
    "telephone1" TEXT,
    "telephone2" TEXT,
    "main_phone" TEXT,
    "primary_contact_id" TEXT,
    "modified_on" TIMESTAMP(3),
    "synced_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "dynamics_account_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "dynamics_system_user" (
    "id" TEXT NOT NULL,
    "organization_id" TEXT NOT NULL,
    "dynamics_system_user_id" TEXT NOT NULL,
    "full_name" TEXT,
    "internal_email_address" TEXT,
    "domain_name" TEXT,
    "is_disabled" BOOLEAN NOT NULL DEFAULT false,
    "azure_ad_object_id" TEXT,
    "synced_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "dynamics_system_user_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "phone_index" (
    "id" TEXT NOT NULL,
    "organization_id" TEXT NOT NULL,
    "e164" TEXT NOT NULL,
    "record_type" TEXT NOT NULL,
    "record_id" TEXT NOT NULL,
    "record_name" TEXT,
    "parent_id" TEXT,
    "parent_name" TEXT,
    "rebuilt_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "phone_index_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rep_mapping" (
    "id" TEXT NOT NULL,
    "organization_id" TEXT NOT NULL,
    "display_name" TEXT NOT NULL,
    "email" TEXT,
    "rc_ext_id" TEXT,
    "ms_object_id" TEXT,
    "dynamics_system_user_id" TEXT,
    "auto_matched" BOOLEAN NOT NULL DEFAULT true,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "updated_by_user_id" TEXT,

    CONSTRAINT "rep_mapping_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "microsoft_user_organization_id_upn_idx" ON "microsoft_user"("organization_id", "upn");

-- CreateIndex
CREATE UNIQUE INDEX "microsoft_user_organization_id_ms_object_id_key" ON "microsoft_user"("organization_id", "ms_object_id");

-- CreateIndex
CREATE INDEX "microsoft_meeting_organization_id_start_time_idx" ON "microsoft_meeting"("organization_id", "start_time");

-- CreateIndex
CREATE INDEX "microsoft_meeting_organization_id_organizer_upn_start_time_idx" ON "microsoft_meeting"("organization_id", "organizer_upn", "start_time");

-- CreateIndex
CREATE UNIQUE INDEX "microsoft_meeting_organization_id_organizer_object_id_graph_key" ON "microsoft_meeting"("organization_id", "organizer_object_id", "graph_event_id");

-- CreateIndex
CREATE INDEX "microsoft_email_daily_organization_id_date_idx" ON "microsoft_email_daily"("organization_id", "date");

-- CreateIndex
CREATE UNIQUE INDEX "microsoft_email_daily_organization_id_user_upn_date_key" ON "microsoft_email_daily"("organization_id", "user_upn", "date");

-- CreateIndex
CREATE INDEX "dynamics_activity_organization_id_owner_system_user_id_idx" ON "dynamics_activity"("organization_id", "owner_system_user_id");

-- CreateIndex
CREATE INDEX "dynamics_activity_organization_id_scheduled_start_idx" ON "dynamics_activity"("organization_id", "scheduled_start");

-- CreateIndex
CREATE INDEX "dynamics_activity_organization_id_activity_type_code_idx" ON "dynamics_activity"("organization_id", "activity_type_code");

-- CreateIndex
CREATE UNIQUE INDEX "dynamics_activity_organization_id_dynamics_activity_id_key" ON "dynamics_activity"("organization_id", "dynamics_activity_id");

-- CreateIndex
CREATE INDEX "dynamics_opportunity_organization_id_owner_system_user_id_idx" ON "dynamics_opportunity"("organization_id", "owner_system_user_id");

-- CreateIndex
CREATE INDEX "dynamics_opportunity_organization_id_state_code_idx" ON "dynamics_opportunity"("organization_id", "state_code");

-- CreateIndex
CREATE UNIQUE INDEX "dynamics_opportunity_organization_id_dynamics_opportunity_i_key" ON "dynamics_opportunity"("organization_id", "dynamics_opportunity_id");

-- CreateIndex
CREATE INDEX "dynamics_contact_organization_id_full_name_idx" ON "dynamics_contact"("organization_id", "full_name");

-- CreateIndex
CREATE UNIQUE INDEX "dynamics_contact_organization_id_dynamics_contact_id_key" ON "dynamics_contact"("organization_id", "dynamics_contact_id");

-- CreateIndex
CREATE INDEX "dynamics_account_organization_id_name_idx" ON "dynamics_account"("organization_id", "name");

-- CreateIndex
CREATE UNIQUE INDEX "dynamics_account_organization_id_dynamics_account_id_key" ON "dynamics_account"("organization_id", "dynamics_account_id");

-- CreateIndex
CREATE INDEX "dynamics_system_user_organization_id_internal_email_address_idx" ON "dynamics_system_user"("organization_id", "internal_email_address");

-- CreateIndex
CREATE UNIQUE INDEX "dynamics_system_user_organization_id_dynamics_system_user_i_key" ON "dynamics_system_user"("organization_id", "dynamics_system_user_id");

-- CreateIndex
CREATE INDEX "phone_index_organization_id_e164_idx" ON "phone_index"("organization_id", "e164");

-- CreateIndex
CREATE INDEX "rep_mapping_organization_id_email_idx" ON "rep_mapping"("organization_id", "email");

-- CreateIndex
CREATE INDEX "rep_mapping_organization_id_rc_ext_id_idx" ON "rep_mapping"("organization_id", "rc_ext_id");

-- CreateIndex
CREATE INDEX "rep_mapping_organization_id_ms_object_id_idx" ON "rep_mapping"("organization_id", "ms_object_id");

-- CreateIndex
CREATE INDEX "rep_mapping_organization_id_dynamics_system_user_id_idx" ON "rep_mapping"("organization_id", "dynamics_system_user_id");

-- AddForeignKey
ALTER TABLE "microsoft_user" ADD CONSTRAINT "microsoft_user_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "microsoft_meeting" ADD CONSTRAINT "microsoft_meeting_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "microsoft_email_daily" ADD CONSTRAINT "microsoft_email_daily_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "dynamics_activity" ADD CONSTRAINT "dynamics_activity_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "dynamics_opportunity" ADD CONSTRAINT "dynamics_opportunity_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "dynamics_contact" ADD CONSTRAINT "dynamics_contact_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "dynamics_account" ADD CONSTRAINT "dynamics_account_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "dynamics_system_user" ADD CONSTRAINT "dynamics_system_user_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "phone_index" ADD CONSTRAINT "phone_index_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rep_mapping" ADD CONSTRAINT "rep_mapping_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
