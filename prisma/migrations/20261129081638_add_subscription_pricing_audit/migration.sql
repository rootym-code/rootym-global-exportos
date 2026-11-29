-- CreateTable
CREATE TABLE "SubscriptionPricingAudit" (
    "id" TEXT NOT NULL,
    "planCode" TEXT NOT NULL,
    "billingInterval" "BillingInterval" NOT NULL,
    "oldAmount" INTEGER NOT NULL,
    "newAmount" INTEGER NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'INR',
    "changedByAdminId" TEXT,
    "changedByName" TEXT NOT NULL,
    "changedByEmail" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SubscriptionPricingAudit_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SubscriptionPricingAudit_planCode_createdAt_idx" ON "SubscriptionPricingAudit"("planCode", "createdAt");

-- CreateIndex
CREATE INDEX "SubscriptionPricingAudit_billingInterval_createdAt_idx" ON "SubscriptionPricingAudit"("billingInterval", "createdAt");

-- CreateIndex
CREATE INDEX "SubscriptionPricingAudit_changedByAdminId_idx" ON "SubscriptionPricingAudit"("changedByAdminId");

-- AddForeignKey
ALTER TABLE "SubscriptionPricingAudit" ADD CONSTRAINT "SubscriptionPricingAudit_changedByAdminId_fkey" FOREIGN KEY ("changedByAdminId") REFERENCES "Admin"("id") ON DELETE SET NULL ON UPDATE CASCADE;
