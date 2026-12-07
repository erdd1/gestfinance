import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/auth/session";
import { listNotifications } from "@/lib/pilotage/alerts";
import { markAllReadAction, openNotificationAction } from "@/app/actions/pilotage";

const dateTime = new Intl.DateTimeFormat("fr-FR", { dateStyle: "short", timeStyle: "short", timeZone: "Africa/Douala" });

const ICON: Record<string, string> = {
  ETAPE_RETARD: "⏱",
  LIVRAISON_RETARD: "📦",
  PAIEMENT_RETARD: "💰",
  BUDGET_SEUIL: "📊",
  BUDGET_DEPASSE: "⚠️",
  CHARGE_DEPASSEE: "🧾",
  RESERVE_BAISSE: "🏦",
  RELANCE: "📞",
  BILAN: "📈",
  TEST: "🔔",
};

export default async function NotificationsPage() {
  const { userId } = await requireUser();
  const notifications = await listNotifications(prisma, userId);
  const unread = notifications.filter((n) => !n.readAt).length;

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold">Notifications</h1>
          <p className="text-sm text-muted">{unread} non lue(s)</p>
        </div>
        {unread > 0 && (
          <form action={markAllReadAction}>
            <button type="submit" className="btn-secondary">Tout marquer comme lu</button>
          </form>
        )}
      </div>
      {notifications.length === 0 ? (
        <p className="card text-center text-sm text-muted">Aucune notification. Les alertes (retards, budgets, relances, bilans) apparaîtront ici.</p>
      ) : (
        <ul className="card divide-y divide-line p-0 sm:p-0" data-testid="notifications-list">
          {notifications.map((n) => (
            <li key={n.id}>
              <form action={openNotificationAction}>
                <input type="hidden" name="id" value={n.id} />
                <button type="submit" className={`flex w-full items-start gap-3 px-4 py-3 text-left hover:bg-surface ${n.readAt ? "" : "bg-blue-50/50"}`}>
                  <span aria-hidden className="text-lg">{ICON[n.type] ?? "🔔"}</span>
                  <span className="min-w-0 flex-1">
                    <span className={`block ${n.readAt ? "" : "font-semibold"}`}>{n.title}</span>
                    <span className="block text-sm text-muted">{n.body}</span>
                    <span className="block text-xs text-muted">{dateTime.format(n.createdAt)}</span>
                  </span>
                  {!n.readAt && <span className="mt-2 h-2 w-2 shrink-0 rounded-full bg-brand" aria-label="Non lue" />}
                </button>
              </form>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
