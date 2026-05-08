-- AlterTable
ALTER TABLE "tv_token" ADD COLUMN     "group_ids" TEXT[] DEFAULT ARRAY[]::TEXT[];
