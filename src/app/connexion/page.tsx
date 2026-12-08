import { redirect } from "next/navigation";
import { readSession } from "@/lib/auth/session";
import { AuthShell } from "@/components/auth-shell";
import { PasswordForm, SecondFactorForm } from "./forms";

export default async function ConnexionPage() {
  const session = await readSession();
  if (session.status === "active") redirect("/");
  if (session.status === "locked") redirect("/verrou");

  return (
    <AuthShell title="Connexion">
      {session.status === "pending" ? <SecondFactorForm /> : <PasswordForm />}
    </AuthShell>
  );
}
