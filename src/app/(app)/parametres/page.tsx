import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/auth/session";
import { formatFCFA } from "@/lib/money";
import { formatDateFr } from "@/lib/periods";
import { getOpening } from "@/lib/wallet/service";
import { BackupCodesForm, IdleForm, OpeningForm, PinSettings } from "./forms";
import { PushSettings } from "@/components/push-settings";
import { FollowUpDaysForm } from "@/components/follow-up-days-form";
import { pushConfig } from "@/lib/pilotage/alerts";
import { appVersion } from "@/lib/version";

const EVENT_LABELS: Record<string, string> = {
  SETUP_STARTED: "Création du compte",
  SETUP_COMPLETED: "Double authentification activée",
  LOGIN_PASSWORD_OK: "Mot de passe accepté",
  LOGIN_FAILED: "Échec de connexion",
  LOGIN_BLOCKED: "Connexion bloquée (trop de tentatives)",
  MFA_OK: "Connexion réussie",
  MFA_FAILED: "Code de vérification incorrect",
  BACKUP_CODE_USED: "Connexion avec un code de secours",
  BACKUP_CODES_REGENERATED: "Codes de secours régénérés",
  LOGOUT: "Déconnexion",
  OPENING_BALANCE_SET: "Solde d'ouverture modifié",
  TRANSACTION_REVERSED: "Opération annulée",
  TRANSACTION_CORRECTED: "Opération corrigée",
  SETTINGS_CHANGED: "Paramètres modifiés",
  PIN_ENABLED: "Code PIN activé ou changé",
  PIN_DISABLED: "Code PIN désactivé",
  PIN_UNLOCKED: "Application déverrouillée par code PIN",
  PIN_FAILED: "Code PIN incorrect",
};

const dateTime = new Intl.DateTimeFormat("fr-FR", { dateStyle: "short", timeStyle: "short", timeZone: "Africa/Douala" });

export default async function ParametresPage() {
  const { userId, email } = await requireUser();
  const [user, opening, remaining, events] = await Promise.all([
    prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { sessionIdleMinutes: true, followUpDays: true, pinHash: true, _count: { select: { pushSubscriptions: true } } } }),
    getOpening(prisma, userId),
    prisma.backupCode.count({ where: { userId, usedAt: null } }),
    prisma.securityEvent.findMany({
      where: { OR: [{ userId }, { email }] },
      orderBy: { createdAt: "desc" },
      take: 30,
    }),
  ]);

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold">Paramètres</h1>

      <section className="card space-y-3">
        <h2 className="font-semibold">Solde d&apos;ouverture</h2>
        <p className="text-sm text-muted">
          Actuel : <strong className="tabular text-ink">{formatFCFA(opening?.amount ?? 0)}</strong>
          {opening && <> au {formatDateFr(opening.date)}</>}. Toute modification est tracée dans le journal ci-dessous.
        </p>
        <OpeningForm amount={opening?.amount ?? 0} date={opening?.date ?? ""} />
      </section>

      <section className="card space-y-3">
        <h2 className="font-semibold">Notifications</h2>
        <PushSettings publicKey={pushConfig()?.publicKey ?? null} devices={user._count.pushSubscriptions} />
      </section>

      <section className="card space-y-3">
        <h2 className="font-semibold">Suivi client</h2>
        <FollowUpDaysForm
          days={user.followUpDays}
          hint="Programmées automatiquement quand une prestation ou une vente passe à « livrée ». Modifiable par prestation dans le catalogue."
        />
      </section>

      <section className="card space-y-3">
        <h2 className="font-semibold">Sécurité</h2>
        <IdleForm minutes={user.sessionIdleMinutes} />
        <div className="border-t border-line pt-3">
          <h3 className="font-medium">Code PIN de l&apos;application</h3>
          <PinSettings key={user.pinHash ? "on" : "off"} enabled={Boolean(user.pinHash)} />
        </div>
        <div className="border-t border-line pt-3">
          <h3 className="font-medium">Codes de secours</h3>
          <p className="mb-2 text-sm text-muted">
            Il vous reste <strong data-testid="backup-remaining">{remaining}</strong> code(s) inutilisé(s). En générer de nouveaux
            invalide les anciens.
          </p>
          <BackupCodesForm />
        </div>
      </section>

      <section className="card">
        <h2 className="mb-2 font-semibold">Journal de sécurité</h2>
        <ul className="divide-y divide-line text-sm" data-testid="security-log">
          {events.map((e) => (
            <li key={e.id} className="flex flex-wrap justify-between gap-x-3 py-2">
              <span className={e.type.endsWith("FAILED") || e.type.includes("BLOCKED") ? "text-neg" : ""}>
                {EVENT_LABELS[e.type] ?? e.type}
                {e.detail && <span className="text-muted"> — {e.detail}</span>}
              </span>
              <span className="text-xs text-muted">
                {dateTime.format(e.createdAt)}
                {e.ip && ` · ${e.ip}`}
              </span>
            </li>
          ))}
        </ul>
      </section>
      <p className="text-center text-xs text-muted" data-testid="app-version">
        CyFinances · version {appVersion().commit}
      </p>
    </div>
  );
}
