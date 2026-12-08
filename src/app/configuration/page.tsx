import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { readSession } from "@/lib/auth/session";
import { getOpening } from "@/lib/wallet/service";
import { todayIso } from "@/lib/periods";
import { AuthShell } from "@/components/auth-shell";
import { OpeningStep } from "./steps";

/**
 * Première utilisation, une fois connecté : saisie du solde d'ouverture.
 * Il n'y a pas d'inscription sur le site : le compte est créé avec scripts/creer-compte.mts.
 */
export default async function ConfigurationPage() {
  const session = await readSession();
  if (session.status !== "active") redirect("/connexion");
  if (await getOpening(prisma, session.userId)) redirect("/");
  return (
    <AuthShell title="Bienvenue">
      <OpeningStep today={todayIso()} />
    </AuthShell>
  );
}
