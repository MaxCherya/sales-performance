-- CreateTable
CREATE TABLE "stats_snapshot" (
    "organization_id" TEXT NOT NULL,
    "range" TEXT NOT NULL,
    "data" JSONB NOT NULL,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "stats_snapshot_pkey" PRIMARY KEY ("organization_id","range")
);

-- AddForeignKey
ALTER TABLE "stats_snapshot" ADD CONSTRAINT "stats_snapshot_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
