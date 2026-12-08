-- Code PIN de l'application installée (verrouillage après 12 h sans ouverture).
ALTER TYPE "SecurityEventType" ADD VALUE 'PIN_ENABLED';
ALTER TYPE "SecurityEventType" ADD VALUE 'PIN_DISABLED';
ALTER TYPE "SecurityEventType" ADD VALUE 'PIN_UNLOCKED';
ALTER TYPE "SecurityEventType" ADD VALUE 'PIN_FAILED';

ALTER TABLE "User" ADD COLUMN "pinHash" TEXT;
ALTER TABLE "Session" ADD COLUMN "pinLocked" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "pinFailures" INTEGER NOT NULL DEFAULT 0;
