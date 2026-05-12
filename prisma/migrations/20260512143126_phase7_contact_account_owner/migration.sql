-- AlterTable
ALTER TABLE "dynamics_account" ADD COLUMN     "owner_email" TEXT,
ADD COLUMN     "owner_system_user_id" TEXT;

-- AlterTable
ALTER TABLE "dynamics_contact" ADD COLUMN     "owner_email" TEXT,
ADD COLUMN     "owner_system_user_id" TEXT;

-- CreateIndex
CREATE INDEX "dynamics_account_organization_id_owner_system_user_id_idx" ON "dynamics_account"("organization_id", "owner_system_user_id");

-- CreateIndex
CREATE INDEX "dynamics_contact_organization_id_owner_system_user_id_idx" ON "dynamics_contact"("organization_id", "owner_system_user_id");
