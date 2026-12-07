import Link from "next/link";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/auth/session";
import { formatFCFA } from "@/lib/money";
import { listEnvelopes, listProfiles } from "@/lib/envelopes/service";
import { ADVICE_DISCLAIMER } from "@/lib/envelopes/calc";
import { Badge } from "@/components/badges";
import { DeleteProfileButton, ProfileForm } from "./profile-form";

export default async function ProfilesPage() {
  const { userId } = await requireUser();
  const [profiles, envelopes] = await Promise.all([listProfiles(prisma, userId), listEnvelopes(prisma, userId)]);
  const envs = envelopes.map((e) => ({ id: e.id, name: e.name }));

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <Link href="/repartition" className="text-sm text-brand underline">← Assistant de répartition</Link>
      <h1 className="text-xl font-bold">Profils de répartition</h1>
      <p className="text-xs text-muted">{ADVICE_DISCLAIMER}</p>

      {profiles.map((p) => (
        <section key={p.id} className="card space-y-2" data-testid="profile">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-semibold">{p.name} {p.isDefault && <Badge className="bg-blue-50 text-brand">Par défaut</Badge>}</h2>
            {profiles.length > 1 && <DeleteProfileButton id={p.id} />}
          </div>
          <p className="text-sm text-muted">
            {p.rules.length === 0 ? "Aucune règle." : p.rules.map((r) => `${r.envelope.name} ${r.mode === "PERCENT" ? `${r.value} %` : formatFCFA(r.value)}`).join(" · ")}
          </p>
          <details>
            <summary className="cursor-pointer text-sm text-brand">Modifier</summary>
            <div className="mt-3">
              <ProfileForm envelopes={envs} profile={{ id: p.id, name: p.name, isDefault: p.isDefault, rules: p.rules.map((r) => ({ envelopeId: r.envelopeId, mode: r.mode, value: r.value })) }} />
            </div>
          </details>
        </section>
      ))}

      <details className="card">
        <summary className="cursor-pointer font-semibold">+ Nouveau profil</summary>
        <div className="mt-3"><ProfileForm envelopes={envs} /></div>
      </details>
    </div>
  );
}
