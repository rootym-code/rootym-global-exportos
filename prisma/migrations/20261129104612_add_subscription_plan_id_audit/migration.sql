-- CreateTable
CREATE TABLE "SubscriptionPlanIdAudit" (
    "id" TEXT NOT NULL,
    "planCode" TEXT NOT NULL,
    "billingInterval" "BillingInterval" NOT NULL,
    "oldRazorpayPlanId" TEXT,
    "newRazorpayPlanId" TEXT NOT NULL,
    "changedByAdminId" TEXT,
    "changedByName" TEXT NOT NULL,
    "changedByEmail" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SubscriptionPlanIdAudit_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SubscriptionPlanIdAudit_planCode_createdAt_idx" ON "SubscriptionPlanIdAudit"("planCode", "createdAt");

-- CreateIndex
CREATE INDEX "SubscriptionPlanIdAudit_billingInterval_createdAt_idx" ON "SubscriptionPlanIdAudit"("billingInterval", "createdAt");

-- CreateIndex
CREATE INDEX "SubscriptionPlanIdAudit_changedByAdminId_idx" ON "SubscriptionPlanIdAudit"("changedByAdminId");

-- AddForeignKey
ALTER TABLE "SubscriptionPlanIdAudit" ADD CONSTRAINT "SubscriptionPlanIdAudit_changedByAdminId_fkey" FOREIGN KEY ("changedByAdminId") REFERENCES "Admin"("id") ON DELETE SET NULL ON UPDATE CASCADE;
