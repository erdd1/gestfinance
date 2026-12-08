-- Sessions de l'application installée (écran d'accueil) : pas d'expiration par inactivité.
ALTER TABLE "Session" ADD COLUMN "installedApp" BOOLEAN NOT NULL DEFAULT false;
