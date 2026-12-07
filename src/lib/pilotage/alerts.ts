/**
 * Alertes : calculées à partir des données, enregistrées comme notifications internes (une seule fois
 * grâce à une clé unique), puis envoyées en push sur les appareils abonnés.
 * Les objectifs financiers ne génèrent jamais d'alerte de retard (choix du propriétaire).
 */
import * as webpush from "web-push";
import type { Db } from "@/lib/db";
import type { NotificationType } from "@/generated/prisma/enums";
import { formatFCFA } from "@/lib/money";
import { addDays, formatDateFr, todayIso } from "@/lib/periods";
import { fromDbDate } from "@/lib/wallet/service";
import { listOrders } from "@/lib/orders/service";
import { budgetReport, listEnvelopes } from "@/lib/envelopes/service";
import { ensureMonthlyReports, monthPeriod } from "./report";

export type AlertCandidate = { key: string; type: NotificationType; title: string; body: string; link: string };

/** Délai minimal entre deux recalculs déclenchés par la navigation. */
export const SYNC_INTERVAL_MS = 5 * 60_000;

export async function computeAlerts(db: Db, userId: string, today = todayIso()): Promise<AlertCandidate[]> {
  const out: AlertCandidate[] = [];
  const [orders, budgets, envelopes, followUps, drops] = await Promise.all([
    listOrders(db, userId, {}, today),
    budgetReport(db, userId, today),
    listEnvelopes(db, userId),
    db.followUp.findMany({ where: { userId, status: "A_FAIRE", dueDate: { lte: new Date(`${today}T00:00:00Z`) } }, include: { client: { select: { name: true } } } }),
    db.envelopeMovement.findMany({
      where: {
        amount: { lt: 0 },
        envelope: { userId, kind: { in: ["EPARGNE", "SECURITE"] } },
        date: { gte: new Date(`${addDays(today, -30)}T00:00:00Z`) },
      },
      include: { envelope: { select: { id: true, name: true } } },
    }),
  ]);

  for (const o of orders) {
    const link = `/commandes/${o.id}`;
    if (o.status !== "ANNULEE" && o.status !== "TERMINEE" && o.status !== "DEVIS") {
      for (const s of o.steps.filter((s) => s.late)) {
        out.push({ key: `etape:${s.id}:${s.dueIso}`, type: "ETAPE_RETARD", title: "Étape en retard", body: `${o.title} — « ${s.title} », échéance ${formatDateFr(s.dueIso!)}`, link });
      }
    }
    if (o.deliveryLate) {
      out.push({ key: `livraison:${o.id}:${o.dueIso}`, type: "LIVRAISON_RETARD", title: "Livraison en retard", body: `${o.title} (${o.client.name}) devait être livrée le ${formatDateFr(o.dueIso!)}`, link });
    }
    if (o.paymentLate) {
      out.push({
        key: `paiement:${o.id}:${o.paymentDueIso}`,
        type: "PAIEMENT_RETARD",
        title: "Paiement client en retard",
        body: `${o.client.name} doit encore ${formatFCFA(o.money.remaining)} pour « ${o.title} » (échéance ${formatDateFr(o.paymentDueIso!)})`,
        link,
      });
    }
    if (o.status !== "ANNULEE") {
      for (const l of o.chargeLines.filter((l) => l.actual > l.planned)) {
        out.push({
          key: `charge:${l.id}`,
          type: "CHARGE_DEPASSEE",
          title: "Dépense supérieure au prévu",
          body: `${o.title} — ${l.label} : ${formatFCFA(l.actual)} dépensés pour ${formatFCFA(l.planned)} prévus`,
          link,
        });
      }
    }
  }

  for (const b of budgets) {
    if (b.level === "DEPASSE") {
      out.push({ key: `budget-depasse:${b.id}:${b.from}`, type: "BUDGET_DEPASSE", title: "Budget dépassé", body: `« ${b.name} » dépassé de ${formatFCFA(b.overrun)} (${formatFCFA(b.consumed)} sur ${formatFCFA(b.available)})`, link: "/budgets" });
    }
    // Seuil seulement s'il est atteint sans être dépassé : un dépassement a sa propre alerte.
    if (b.level === "SEUIL") {
      out.push({ key: `budget-seuil:${b.id}:${b.from}`, type: "BUDGET_SEUIL", title: "Budget proche du plafond", body: `« ${b.name} » : ${b.percent} % consommé (seuil ${b.alertPercent} %)`, link: "/budgets" });
    }
  }

  for (const e of envelopes) {
    if (e.alertThreshold !== null && e.balance < e.alertThreshold) {
      out.push({ key: `reserve-seuil:${e.id}:${today.slice(0, 7)}`, type: "RESERVE_BAISSE", title: "Réserve sous le seuil", body: `« ${e.name} » : ${formatFCFA(e.balance)} (seuil ${formatFCFA(e.alertThreshold)})`, link: `/enveloppes/${e.id}` });
    }
  }
  for (const m of drops) {
    out.push({ key: `reserve-baisse:${m.id}`, type: "RESERVE_BAISSE", title: "Épargne / réserve en baisse", body: `« ${m.envelope.name} » : ${formatFCFA(m.amount)}${m.description ? ` (${m.description})` : ""}`, link: `/enveloppes/${m.envelope.id}` });
  }

  for (const f of followUps) {
    out.push({ key: `relance:${f.id}`, type: "RELANCE", title: "Relance client à faire", body: `${f.client.name} — ${f.objective} (prévue le ${formatDateFr(fromDbDate(f.dueDate))})`, link: "/relances" });
  }
  return out;
}

/** Recalcule les alertes et crée les notifications nouvelles. Génère aussi les bilans mensuels manquants. */
export async function syncAlerts(db: Db, userId: string, today = todayIso()) {
  const months = await ensureMonthlyReports(db, userId, today);
  const candidates = await computeAlerts(db, userId, today);
  for (const m of months) {
    candidates.push({ key: `bilan:${m}`, type: "BILAN", title: "Bilan mensuel disponible", body: `Le bilan de ${monthPeriod(m).label} est prêt.`, link: `/bilans/${m}` });
  }
  const existing = new Set(
    (await db.notification.findMany({ where: { userId, key: { in: candidates.map((c) => c.key) } }, select: { key: true } })).map((n) => n.key),
  );
  const fresh = candidates.filter((c) => !existing.has(c.key));
  if (fresh.length) {
    await db.notification.createMany({ data: fresh.map((c) => ({ ...c, userId })), skipDuplicates: true });
  }
  await db.user.update({ where: { id: userId }, data: { lastAlertSyncAt: new Date() } });
  return db.notification.findMany({ where: { userId, key: { in: fresh.map((c) => c.key) }, pushedAt: null } });
}

/** Recalcul au plus toutes les 5 minutes lors de la navigation. */
export async function syncIfStale(db: Db, userId: string) {
  const user = await db.user.findUniqueOrThrow({ where: { id: userId }, select: { lastAlertSyncAt: true } });
  if (user.lastAlertSyncAt && Date.now() - user.lastAlertSyncAt.getTime() < SYNC_INTERVAL_MS) return [];
  return syncAlerts(db, userId);
}

// ---------- Web Push ----------

export function pushConfig() {
  const publicKey = process.env.VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  const subject = process.env.VAPID_SUBJECT;
  return publicKey && privateKey && subject ? { publicKey, privateKey, subject } : null;
}

let vapidSet = false;

/** Envoie les notifications sur tous les appareils abonnés ; supprime les abonnements expirés. */
export async function pushNotifications(db: Db, userId: string, notifications: { id: string; title: string; body: string; link: string }[]) {
  const config = pushConfig();
  if (!config || notifications.length === 0) return { sent: 0, failed: 0 };
  if (!vapidSet) {
    webpush.setVapidDetails(config.subject, config.publicKey, config.privateKey);
    vapidSet = true;
  }
  const subs = await db.pushSubscription.findMany({ where: { userId } });
  let sent = 0, failed = 0;
  for (const n of notifications) {
    const payload = JSON.stringify({ title: n.title, body: n.body, link: n.link });
    for (const s of subs) {
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, { TTL: 86_400 });
        sent++;
      } catch (e) {
        failed++;
        const status = (e as { statusCode?: number }).statusCode;
        if (status === 404 || status === 410) await db.pushSubscription.delete({ where: { id: s.id } }).catch(() => {});
      }
    }
    await db.notification.update({ where: { id: n.id }, data: { pushedAt: new Date() } });
  }
  return { sent, failed };
}

// ---------- Lecture ----------

export async function listNotifications(db: Db, userId: string, take = 100) {
  return db.notification.findMany({ where: { userId }, orderBy: { createdAt: "desc" }, take });
}

export async function unreadCount(db: Db, userId: string) {
  return db.notification.count({ where: { userId, readAt: null } });
}

export async function markRead(db: Db, userId: string, id?: string) {
  return db.notification.updateMany({ where: { userId, readAt: null, ...(id ? { id } : {}) }, data: { readAt: new Date() } });
}
