import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/auth/session";
import { todayIso, isIsoDate } from "@/lib/periods";
import { firstParam, type SearchParams } from "@/lib/period-params";
import { FEEDBACK_TYPE_LABELS, feedbackStats, listFeedback, type FeedbackType } from "@/lib/pilotage/feedback";
import { ACTIVITIES, ACTIVITY_LABELS } from "@/lib/orders/calc";
import Link from "next/link";
import { FeedbackItem } from "@/components/feedback";

export default async function RetoursPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const { userId } = await requireUser();
  const sp = await searchParams;
  const type = firstParam(sp.type);
  const activity = firstParam(sp.activite);
  const clientId = firstParam(sp.client) || undefined;
  const from = firstParam(sp.du);
  const to = firstParam(sp.au);
  const [rows, clients] = await Promise.all([
    listFeedback(prisma, userId, {
      clientId,
      type: type && type in FEEDBACK_TYPE_LABELS ? (type as FeedbackType) : undefined,
      activity: activity && (ACTIVITIES as string[]).includes(activity) ? activity : undefined,
      from: isIsoDate(from) ? from : undefined,
      to: isIsoDate(to) ? to : undefined,
      openActions: firstParam(sp.actions) === "1",
    }),
    prisma.client.findMany({ where: { userId }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
  ]);
  const stats = feedbackStats(rows.map((r) => ({ type: r.type, rating: r.rating, actionStatus: r.actionStatus, prestation: r.order?.catalogItem?.name ?? r.order?.title ?? null })));
  const today = todayIso();

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-bold">Retours clients</h1>
        <p className="text-sm text-muted">Satisfaction, suggestions, réclamations… et les actions d&apos;amélioration décidées.</p>
      </div>

      <form method="get" className="card grid gap-2 sm:grid-cols-3 lg:grid-cols-6" role="search">
        <select name="type" defaultValue={type ?? ""} aria-label="Type" className="field py-2">
          <option value="">Tous les types</option>
          {Object.entries(FEEDBACK_TYPE_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
        <select name="activite" defaultValue={activity ?? ""} aria-label="Activité" className="field py-2">
          <option value="">Toutes activités</option>
          {ACTIVITIES.map((a) => <option key={a} value={a}>{ACTIVITY_LABELS[a]}</option>)}
        </select>
        <select name="client" defaultValue={clientId ?? ""} aria-label="Client" className="field py-2">
          <option value="">Tous les clients</option>
          {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <input name="du" type="date" defaultValue={from} aria-label="Du" className="field py-2" />
        <input name="au" type="date" defaultValue={to} aria-label="Au" className="field py-2" />
        <div className="flex items-center gap-2">
          <label className="flex items-center gap-1 text-sm"><input type="checkbox" name="actions" value="1" defaultChecked={firstParam(sp.actions) === "1"} /> Actions ouvertes</label>
          <button type="submit" className="btn-secondary px-3 py-2">Filtrer</button>
        </div>
      </form>

      <section className="grid gap-3 sm:grid-cols-4" data-testid="feedback-stats">
        <div className="card"><p className="text-sm text-muted">Retours</p><p className="text-2xl font-semibold">{stats.total}</p></div>
        <div className="card"><p className="text-sm text-muted">Satisfaction moyenne</p><p className="text-2xl font-semibold">{stats.avgRating !== null ? `${stats.avgRating} / 5` : "—"}</p></div>
        <div className="card"><p className="text-sm text-muted">Problèmes signalés</p><p className={`text-2xl font-semibold ${stats.problemCount ? "text-neg" : ""}`}>{stats.problemCount}</p></div>
        <div className="card"><p className="text-sm text-muted">Actions en cours</p><p className={`text-2xl font-semibold ${stats.openActions ? "text-warn" : ""}`}>{stats.openActions}</p></div>
      </section>

      {stats.total > 0 && (
        <section className="grid gap-3 md:grid-cols-3">
          <div className="card text-sm">
            <h2 className="mb-1 font-semibold">Retours les plus fréquents</h2>
            <ul>{stats.byType.map((t) => <li key={t.type}>{FEEDBACK_TYPE_LABELS[t.type]} : {t.count}</li>)}</ul>
          </div>
          <div className="card text-sm">
            <h2 className="mb-1 font-semibold">Problèmes récurrents</h2>
            {stats.recurrentProblems.length ? (
              <ul>{stats.recurrentProblems.map((p) => <li key={p.prestation} className="text-neg">{p.prestation} : {p.count} problèmes</li>)}</ul>
            ) : <p className="text-muted">Aucun problème répété.</p>}
          </div>
          <div className="card text-sm">
            <h2 className="mb-1 font-semibold">Prestations les mieux notées</h2>
            {stats.bestRated.length ? (
              <ul>{stats.bestRated.slice(0, 5).map((b) => <li key={b.prestation}>{b.prestation} : {b.avg} / 5 ({b.count} avis)</li>)}</ul>
            ) : <p className="text-muted">Pas encore de note.</p>}
          </div>
        </section>
      )}

      <section className="card">
        <h2 className="font-semibold">Historique</h2>
        {rows.length === 0 ? <p className="text-sm text-muted">Aucun retour pour ces filtres.</p> : (
          <ul className="divide-y divide-line" data-testid="feedback-list">
            {rows.map((r) => <FeedbackItem key={r.id} f={r} today={today} />)}
          </ul>
        )}
      </section>

      <details className="card">
        <summary className="cursor-pointer font-semibold">+ Enregistrer un retour</summary>
        <p className="mt-2 text-xs text-muted">Pour un retour sur une prestation précise, passez plutôt par la fiche de la commande.</p>
        <div className="mt-3"><ClientPicker clients={clients} /></div>
      </details>
    </div>
  );
}

function ClientPicker({ clients }: { clients: { id: string; name: string }[] }) {
  return (
    <div className="space-y-2">
      <p className="text-sm">Choisissez le client : le formulaire se trouve sur sa fiche.</p>
      <div className="flex flex-wrap gap-2">
        {clients.map((c) => <Link key={c.id} className="btn-secondary px-3 py-1.5" href={`/clients/${c.id}#retours`}>{c.name}</Link>)}
      </div>
    </div>
  );
}
