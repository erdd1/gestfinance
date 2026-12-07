import Link from "next/link";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/auth/session";
import { formatFCFA } from "@/lib/money";
import { formatDateFr, todayIso } from "@/lib/periods";
import { getAllocationOverview, listGoals } from "@/lib/envelopes/service";
import { archiveGoalAction } from "@/app/actions/envelopes";
import { Badge, ProgressBar } from "@/components/badges";
import { GoalForm, GoalMoveForm } from "./forms";

const PRIORITY = { 1: "Haute", 2: "Normale", 3: "Basse" } as Record<number, string>;

export default async function GoalsPage() {
  const { userId } = await requireUser();
  const [overview, goals] = await Promise.all([getAllocationOverview(prisma, userId), listGoals(prisma, userId)]);
  const envs = overview.envelopes.filter((e) => e.active).map((e) => ({ id: e.id, name: e.name }));
  const today = todayIso();

  if (envs.length === 0) {
    return (
      <div className="card space-y-2">
        <h1 className="text-xl font-bold">Objectifs</h1>
        <p className="text-sm">Les objectifs s&apos;appuient sur les enveloppes : mettez-les d&apos;abord en place.</p>
        <Link href="/enveloppes" className="btn-primary">Aller aux enveloppes</Link>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-bold">Objectifs financiers</h1>
        <p className="text-sm text-muted">
          L&apos;argent mis de côté reste dans le Wallet, affecté à l&apos;enveloppe de l&apos;objectif. Argent libre disponible :{" "}
          <strong className="tabular text-ink">{formatFCFA(overview.free)}</strong>
        </p>
      </div>

      {goals.length === 0 ? (
        <p className="card text-center text-sm text-muted">Aucun objectif pour l&apos;instant.</p>
      ) : (
        <ul className="grid gap-3 md:grid-cols-2" data-testid="goals-list">
          {goals.map((g) => (
            <li key={g.id} className="card space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-semibold">{g.name} {g.reached && <Badge className="bg-emerald-50 text-pos">Atteint</Badge>}</p>
                  <p className="text-xs text-muted">
                    Priorité {PRIORITY[g.priority].toLowerCase()} · enveloppe {g.envelope.name}
                    {g.targetIso && ` · pour le ${formatDateFr(g.targetIso)}`}
                  </p>
                </div>
                <p className="tabular text-right text-sm"><strong>{formatFCFA(g.saved)}</strong><br /><span className="text-muted">sur {formatFCFA(g.target)}</span></p>
              </div>
              <ProgressBar value={g.percent} />
              <p className="text-xs text-muted">Reste {formatFCFA(g.remaining)}</p>
              <GoalMoveForm goalId={g.id} today={today} />
              <details>
                <summary className="cursor-pointer text-xs text-brand">Modifier</summary>
                <div className="mt-2 space-y-2">
                  <GoalForm envelopes={envs} goal={{ id: g.id, name: g.name, target: g.target, targetDate: g.targetIso ?? "", priority: g.priority, envelopeId: g.envelopeId }} />
                  <form action={archiveGoalAction}>
                    <input type="hidden" name="id" value={g.id} />
                    <input type="hidden" name="archived" value="true" />
                    <button type="submit" className="text-xs text-muted underline">Archiver l&apos;objectif</button>
                  </form>
                </div>
              </details>
            </li>
          ))}
        </ul>
      )}

      <details className="card" open={goals.length === 0}>
        <summary className="cursor-pointer font-semibold">+ Nouvel objectif</summary>
        <div className="mt-3"><GoalForm envelopes={envs} /></div>
      </details>
    </div>
  );
}
