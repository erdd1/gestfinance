import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/auth/session";
import { todayIso } from "@/lib/periods";
import { listFollowUps } from "@/lib/pilotage/followups";
import { FollowUpItem, NewFollowUpForm, type FollowUpView } from "@/components/followups";

export default async function RelancesPage() {
  const { userId } = await requireUser();
  const today = todayIso();
  const [all, clients] = await Promise.all([
    listFollowUps(prisma, userId, {}, today),
    prisma.client.findMany({ where: { userId, archived: false }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
  ]);
  const late = all.filter((f) => f.bucket === "EN_RETARD");
  const now = all.filter((f) => f.bucket === "AUJOURDHUI");
  const upcoming = all.filter((f) => f.bucket === "A_VENIR");
  const done = all.filter((f) => f.bucket === "FAITE").reverse().slice(0, 30);

  const section = (title: string, list: FollowUpView[], testId: string, empty: string) => (
    <section className="card" data-testid={testId}>
      <h2 className="font-semibold">{title} <span className="text-sm font-normal text-muted">({list.length})</span></h2>
      {list.length === 0 ? <p className="mt-1 text-sm text-muted">{empty}</p> : (
        <ul className="divide-y divide-line">{list.map((f) => <FollowUpItem key={f.id} f={f} today={today} />)}</ul>
      )}
    </section>
  );

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-bold">Relances clients</h1>
        <p className="text-sm text-muted">
          Rappels pour vous : aucun message n&apos;est envoyé automatiquement au client. Le lien WhatsApp ouvre la conversation.
        </p>
      </div>
      {section("En retard", late, "followups-late", "Aucune relance en retard.")}
      {section("Aujourd'hui", now, "followups-today", "Rien pour aujourd'hui.")}
      {section("À venir", upcoming, "followups-upcoming", "Aucune relance programmée.")}
      <details className="card">
        <summary className="cursor-pointer font-semibold">+ Programmer une relance</summary>
        <div className="mt-3"><NewFollowUpForm clients={clients} today={today} /></div>
      </details>
      {section("Terminées (30 dernières)", done, "followups-done", "Aucune relance terminée.")}
    </div>
  );
}
