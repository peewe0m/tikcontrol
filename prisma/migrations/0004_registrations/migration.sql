-- CreateEnum
CREATE TYPE "Access" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

-- AlterTable
ALTER TABLE "Owner" ADD COLUMN     "access" "Access" NOT NULL DEFAULT 'PENDING';

UPDATE "Owner" SET access = 'APPROVED' WHERE id = 'primary';
