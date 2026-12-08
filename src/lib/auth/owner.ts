/**
 * Création du compte propriétaire (unique). Elle ne se fait PAS depuis le site :
 * uniquement avec le script scripts/creer-compte.mts, lancé par le propriétaire sur son ordinateur.
 */
import { z } from "zod";
import type { Db } from "@/lib/db";
import { MIN_PASSWORD_LENGTH, hashPassword, logEvent, replaceBackupCodes } from "./core";
import { verifyTotp } from "@/lib/totp";
import { seedDefaultCategories } from "@/lib/wallet/service";

export class OwnerError extends Error {}

const emailSchema = z.string().trim().toLowerCase().email().max(200);

export function validateOwnerInput(email: string, password: string, confirm: string) {
  const parsed = emailSchema.safeParse(email);
  if (!parsed.success) throw new OwnerError("Adresse e-mail invalide.");
  if (password.length < MIN_PASSWORD_LENGTH) throw new OwnerError(`Le mot de passe doit contenir au moins ${MIN_PASSWORD_LENGTH} caractères.`);
  if (password.length > 200) throw new OwnerError("Mot de passe trop long.");
  if (password !== confirm) throw new OwnerError("Les deux mots de passe ne correspondent pas.");
  return parsed.data;
}

export async function ownerExists(db: Db) {
  return (await db.user.count()) > 0;
}

/**
 * Crée le compte propriétaire avec la double authentification déjà activée.
 * Le code TOTP saisi prouve que Google Authenticator est bien configuré avant d'enregistrer quoi que ce soit.
 * Retourne les 10 codes de secours (à afficher une seule fois).
 */
export async function createOwnerAccount(
  db: Db,
  input: { email: string; password: string; confirm: string; totpSecret: string; totpCode: string; now?: number },
) {
  const email = validateOwnerInput(input.email, input.password, input.confirm);
  if (await ownerExists(db)) throw new OwnerError("Un compte existe déjà : l'application n'a qu'un seul propriétaire.");
  const step = verifyTotp(input.totpSecret, input.totpCode, 0, input.now);
  if (step === null) throw new OwnerError("Code Google Authenticator incorrect.");

  const user = await db.user.create({
    data: { email, passwordHash: await hashPassword(input.password), totpSecret: input.totpSecret, totpEnabled: true, totpLastStep: step },
  });
  await seedDefaultCategories(db, user.id);
  const backupCodes = await replaceBackupCodes(db, user.id);
  await logEvent(db, "SETUP_COMPLETED", { userId: user.id, email, detail: "compte créé par script" });
  return { userId: user.id, email, backupCodes };
}
