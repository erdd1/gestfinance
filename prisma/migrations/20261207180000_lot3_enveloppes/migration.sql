-- CreateEnum
CREATE TYPE "EnvelopeKind" AS ENUM ('FONCTIONNEMENT', 'ENGAGEMENTS', 'SECURITE', 'EPARGNE', 'REMUNERATION', 'REINVESTISSEMENT', 'IMPREVUS', 'AUTRE');

-- CreateEnum
CREATE TYPE "MovementKind" AS ENUM ('REPARTITION', 'AFFECTATION', 'LIBERATION', 'PRELEVEMENT', 'TRANSFERT', 'ANNULATION');

-- CreateEnum
CREATE TYPE "RuleMode" AS ENUM ('PERCENT', 'FIXED');

-- CreateEnum
CREATE TYPE "AllocationStatus" AS ENUM ('APPLIQUEE', 'REFUSEE', 'ANNULEE');

-- CreateEnum
CREATE TYPE "BudgetScope" AS ENUM ('PRO', 'PERSO');

-- CreateTable
CREATE TABLE "Envelope" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "kind" "EnvelopeKind" NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "position" INTEGER NOT NULL DEFAULT 0,
    "alertThreshold" INTEGER,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Envelope_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EnvelopeMovement" (
    "id" TEXT NOT NULL,
    "envelopeId" TEXT NOT NULL,
    "amount" INTEGER NOT NULL,
    "kind" "MovementKind" NOT NULL,
    "date" DATE NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "transactionId" TEXT,
    "allocationId" TEXT,
    "orderId" TEXT,
    "goalId" TEXT,
    "reversesId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EnvelopeMovement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AllocationProfile" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AllocationProfile_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AllocationRule" (
    "id" TEXT NOT NULL,
    "profileId" TEXT NOT NULL,
    "envelopeId" TEXT NOT NULL,
    "mode" "RuleMode" NOT NULL DEFAULT 'PERCENT',
    "value" INTEGER NOT NULL,
    "position" INTEGER NOT NULL,

    CONSTRAINT "AllocationRule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Allocation" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "profileName" TEXT NOT NULL DEFAULT '',
    "sourceTransactionId" TEXT,
    "baseAmount" INTEGER NOT NULL,
    "reservedForCharges" INTEGER NOT NULL DEFAULT 0,
    "date" DATE NOT NULL,
    "status" "AllocationStatus" NOT NULL,
    "note" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Allocation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Goal" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "target" INTEGER NOT NULL,
    "targetDate" DATE,
    "priority" INTEGER NOT NULL DEFAULT 2,
    "envelopeId" TEXT NOT NULL,
    "achieved" BOOLEAN NOT NULL DEFAULT false,
    "archived" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Goal_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Budget" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "scope" "BudgetScope" NOT NULL,
    "amount" INTEGER NOT NULL,
    "startDate" DATE,
    "endDate" DATE,
    "alertPercent" INTEGER NOT NULL DEFAULT 80,
    "carryOver" BOOLEAN NOT NULL DEFAULT false,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Budget_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BudgetCategory" (
    "budgetId" TEXT NOT NULL,
    "categoryId" TEXT NOT NULL,

    CONSTRAINT "BudgetCategory_pkey" PRIMARY KEY ("budgetId","categoryId")
);

-- CreateIndex
CREATE UNIQUE INDEX "Envelope_userId_name_key" ON "Envelope"("userId", "name");

-- CreateIndex
CREATE UNIQUE INDEX "EnvelopeMovement_reversesId_key" ON "EnvelopeMovement"("reversesId");

-- CreateIndex
CREATE INDEX "EnvelopeMovement_envelopeId_date_idx" ON "EnvelopeMovement"("envelopeId", "date");

-- CreateIndex
CREATE INDEX "EnvelopeMovement_transactionId_idx" ON "EnvelopeMovement"("transactionId");

-- CreateIndex
CREATE INDEX "EnvelopeMovement_orderId_idx" ON "EnvelopeMovement"("orderId");

-- CreateIndex
CREATE INDEX "EnvelopeMovement_goalId_idx" ON "EnvelopeMovement"("goalId");

-- CreateIndex
CREATE UNIQUE INDEX "AllocationProfile_userId_name_key" ON "AllocationProfile"("userId", "name");

-- CreateIndex
CREATE UNIQUE INDEX "AllocationRule_profileId_envelopeId_key" ON "AllocationRule"("profileId", "envelopeId");

-- CreateIndex
CREATE INDEX "Allocation_userId_createdAt_idx" ON "Allocation"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "Allocation_sourceTransactionId_idx" ON "Allocation"("sourceTransactionId");

-- AddForeignKey
ALTER TABLE "Envelope" ADD CONSTRAINT "Envelope_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EnvelopeMovement" ADD CONSTRAINT "EnvelopeMovement_envelopeId_fkey" FOREIGN KEY ("envelopeId") REFERENCES "Envelope"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EnvelopeMovement" ADD CONSTRAINT "EnvelopeMovement_transactionId_fkey" FOREIGN KEY ("transactionId") REFERENCES "Transaction"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EnvelopeMovement" ADD CONSTRAINT "EnvelopeMovement_allocationId_fkey" FOREIGN KEY ("allocationId") REFERENCES "Allocation"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EnvelopeMovement" ADD CONSTRAINT "EnvelopeMovement_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EnvelopeMovement" ADD CONSTRAINT "EnvelopeMovement_goalId_fkey" FOREIGN KEY ("goalId") REFERENCES "Goal"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EnvelopeMovement" ADD CONSTRAINT "EnvelopeMovement_reversesId_fkey" FOREIGN KEY ("reversesId") REFERENCES "EnvelopeMovement"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AllocationProfile" ADD CONSTRAINT "AllocationProfile_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AllocationRule" ADD CONSTRAINT "AllocationRule_profileId_fkey" FOREIGN KEY ("profileId") REFERENCES "AllocationProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AllocationRule" ADD CONSTRAINT "AllocationRule_envelopeId_fkey" FOREIGN KEY ("envelopeId") REFERENCES "Envelope"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Allocation" ADD CONSTRAINT "Allocation_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Allocation" ADD CONSTRAINT "Allocation_sourceTransactionId_fkey" FOREIGN KEY ("sourceTransactionId") REFERENCES "Transaction"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Goal" ADD CONSTRAINT "Goal_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Goal" ADD CONSTRAINT "Goal_envelopeId_fkey" FOREIGN KEY ("envelopeId") REFERENCES "Envelope"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Budget" ADD CONSTRAINT "Budget_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BudgetCategory" ADD CONSTRAINT "BudgetCategory_budgetId_fkey" FOREIGN KEY ("budgetId") REFERENCES "Budget"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BudgetCategory" ADD CONSTRAINT "BudgetCategory_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "Category"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

