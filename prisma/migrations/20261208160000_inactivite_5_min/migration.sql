-- Navigateur : déconnexion après 5 minutes d'inactivité (au lieu de 30). L'application installée n'est pas concernée.
ALTER TABLE "User" ALTER COLUMN "sessionIdleMinutes" SET DEFAULT 5;
UPDATE "User" SET "sessionIdleMinutes" = 5 WHERE "sessionIdleMinutes" = 30;
