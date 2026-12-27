-- AlterTable
ALTER TABLE "Owner" ADD COLUMN     "termDays" INTEGER,
ADD COLUMN     "validUntil" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "Payment" ADD COLUMN     "days" INTEGER,
ADD COLUMN     "method" TEXT NOT NULL DEFAULT 'manual';

-- CreateTable
CREATE TABLE "Branch" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "code" TEXT NOT NULL,

    CONSTRAINT "Branch_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BranchSale" (
    "id" UUID NOT NULL,
    "branchId" UUID NOT NULL,
    "day" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "reference" TEXT NOT NULL,
    "cents" BIGINT NOT NULL,
    "observedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BranchSale_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Branch_organizationId_code_key" ON "Branch"("organizationId", "code");

-- CreateIndex
CREATE INDEX "BranchSale_branchId_day_idx" ON "BranchSale"("branchId", "day");

-- CreateIndex
CREATE UNIQUE INDEX "BranchSale_branchId_source_reference_day_key" ON "BranchSale"("branchId", "source", "reference", "day");

-- AddForeignKey
ALTER TABLE "Branch" ADD CONSTRAINT "Branch_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BranchSale" ADD CONSTRAINT "BranchSale_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "BranchSale" ADD COLUMN "dedupe" TEXT NOT NULL;
CREATE UNIQUE INDEX "BranchSale_dedupe_key" ON "BranchSale"("dedupe");
ALTER TABLE "BranchSale" ADD CONSTRAINT "valid_cents" CHECK ("cents" >= 0);
