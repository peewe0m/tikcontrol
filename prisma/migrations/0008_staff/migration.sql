CREATE TABLE "Assignment" (
 "id" UUID PRIMARY KEY,
 "branchId" UUID NOT NULL REFERENCES "Branch"("id") ON DELETE CASCADE,
 "employeeId" TEXT NOT NULL REFERENCES "Owner"("id") ON DELETE CASCADE,
 "role" TEXT NOT NULL CHECK ("role" IN ('Manager','Staff'))
);
CREATE UNIQUE INDEX "Assignment_employeeId_branchId_key" ON "Assignment"("employeeId","branchId");
