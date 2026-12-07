import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { readSession } from "@/lib/auth/session";
import { AuthShell } from "@/components/auth-shell";
import { PasswordForm, SecondFactorForm } from "./forms";

export default async function ConnexionPage() {
  const user = await prisma.user.findFirst({ select: { totpEnabled: true } });
  if (!user?.totpEnabled) redirect("/configuration");

  const session = await readSession();
  if (session.status === "active") redirect("/");

  return (
    <AuthShell title="Connexion">
      {session.status === "pending" ? <SecondFactorForm /> : <PasswordForm />}
    </AuthShell>
  );
}
