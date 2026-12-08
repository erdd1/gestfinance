import { redirect } from "next/navigation";
import { readSession } from "@/lib/auth/session";
import { AuthShell } from "@/components/auth-shell";
import { UnlockForm } from "./unlock-form";

/** Application installée verrouillée (12 h sans ouverture) : saisie du code PIN. */
export default async function VerrouPage() {
  const session = await readSession();
  if (session.status === "active") redirect("/");
  if (session.status !== "locked") redirect("/connexion");
  return (
    <AuthShell title="Code PIN">
      <UnlockForm />
    </AuthShell>
  );
}
