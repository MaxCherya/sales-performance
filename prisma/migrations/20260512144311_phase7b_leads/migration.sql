-- CreateTable
CREATE TABLE "dynamics_lead" (
    "id" TEXT NOT NULL,
    "organization_id" TEXT NOT NULL,
    "dynamics_lead_id" TEXT NOT NULL,
    "subject" TEXT,
    "full_name" TEXT,
    "first_name" TEXT,
    "last_name" TEXT,
    "company_name" TEXT,
    "email" TEXT,
    "telephone1" TEXT,
    "mobile_phone" TEXT,
    "state_code" INTEGER,
    "status_code" INTEGER,
    "owner_system_user_id" TEXT,
    "owner_email" TEXT,
    "created_on" TIMESTAMP(3),
    "modified_on" TIMESTAMP(3),
    "synced_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "dynamics_lead_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "dynamics_lead_organization_id_owner_system_user_id_idx" ON "dynamics_lead"("organization_id", "owner_system_user_id");

-- CreateIndex
CREATE INDEX "dynamics_lead_organization_id_state_code_idx" ON "dynamics_lead"("organization_id", "state_code");

-- CreateIndex
CREATE UNIQUE INDEX "dynamics_lead_organization_id_dynamics_lead_id_key" ON "dynamics_lead"("organization_id", "dynamics_lead_id");

-- AddForeignKey
ALTER TABLE "dynamics_lead" ADD CONSTRAINT "dynamics_lead_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
