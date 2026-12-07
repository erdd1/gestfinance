import { redirect } from "next/navigation";
import QRCode from "qrcode";
import { prisma } from "@/lib/db";
import { readSession } from "@/lib/auth/session";
import { otpauthUri } from "@/lib/totp";
import { getOpening } from "@/lib/wallet/service";
import { todayIso } from "@/lib/periods";
import { AuthShell } from "@/components/auth-shell";
import { AccountStep, SetupFlow } from "./steps";

export default async function ConfigurationPage() {
  const user = await prisma.user.findFirst();
  const session = await readSession();

  if (user?.totpEnabled) {
    if (session.status !== "active") redirect("/connexion");
    if (await getOpening(prisma, user.id)) redirect("/");
    return (
      <AuthShell title="Configuration">
        <SetupFlow mode="opening" today={todayIso()} />
      </AuthShell>
    );
  }

  if (user && session.status === "pending" && session.userId === user.id) {
    const uri = otpauthUri(user.totpSecret, user.email);
    const qr = await QRCode.toDataURL(uri, { margin: 1, width: 220 });
    return (
      <AuthShell title="Configuration">
        <SetupFlow mode="totp" qr={qr} secret={user.totpSecret.replace(/(.{4})/g, "$1 ").trim()} today={todayIso()} />
      </AuthShell>
    );
  }

  return (
    <AuthShell title={user ? "Reprendre la configuration" : "Créer votre compte"}>
      <AccountStep resume={Boolean(user)} needsToken={Boolean(process.env.SETUP_TOKEN)} />
    </AuthShell>
  );
}
