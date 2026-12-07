"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/auth/session";
import { WalletError } from "@/lib/wallet/service";
import { cancelFollowUp, completeFollowUp, createFollowUp, parseDays, setCatalogFollowUpDays, setDefaultFollowUpDays, updateFollowUp } from "@/lib/pilotage/followups";
import { createFeedback, updateFeedback } from "@/lib/pilotage/feedback";
import { markRead, pushConfig, pushNotifications } from "@/lib/pilotage/alerts";
import type { FormState } from "@/components/form";

async function run(fn: () => Promise<unknown>): Promise<FormState> {
  try {
    await fn();
    return undefined;
  } catch (e) {
    if (e instanceof WalletError) return { error: e.message };
    throw e;
  }
}

const f = (fd: FormData, n: string) => String(fd.get(n) ?? "");

function refresh() {
  revalidatePath("/", "layout");
}

// ---------- Relances ----------

export async function createFollowUpAction(_p: FormState, fd: FormData): Promise<FormState> {
  const { userId } = await requireUser();
  const r = await run(() => createFollowUp(prisma, userId, { clientId: fd.get("clientId"), orderId: fd.get("orderId"), dueDate: fd.get("dueDate"), objective: fd.get("objective"), notes: fd.get("notes") }));
  if (r?.error) return r;
  refresh();
  return { ok: "Relance programmée." };
}

export async function updateFollowUpAction(_p: FormState, fd: FormData): Promise<FormState> {
  const { userId } = await requireUser();
  const r = await run(() => updateFollowUp(prisma, userId, f(fd, "id"), { dueDate: fd.get("dueDate"), objective: fd.get("objective"), notes: fd.get("notes") }));
  if (r?.error) return r;
  refresh();
  return { ok: "Relance modifiée." };
}

export async function completeFollowUpAction(_p: FormState, fd: FormData): Promise<FormState> {
  const { userId } = await requireUser();
  const r = await run(() =>
    completeFollowUp(prisma, userId, f(fd, "id"), {
      date: fd.get("date"),
      channel: fd.get("channel"),
      result: fd.get("result"),
      nextAction: fd.get("nextAction"),
      nextDate: fd.get("nextDate") || null,
    }),
  );
  if (r?.error) return r;
  refresh();
  return { ok: "Contact enregistré." };
}

export async function cancelFollowUpAction(fd: FormData) {
  const { userId } = await requireUser();
  await cancelFollowUp(prisma, userId, f(fd, "id"));
  refresh();
}

export async function followUpDaysAction(_p: FormState, fd: FormData): Promise<FormState> {
  const { userId } = await requireUser();
  const catalogItemId = f(fd, "catalogItemId");
  const days = parseDays(f(fd, "days"));
  const r = await run(() => (catalogItemId ? setCatalogFollowUpDays(prisma, userId, catalogItemId, days) : setDefaultFollowUpDays(prisma, userId, days)));
  if (r?.error) return r;
  refresh();
  return { ok: "Calendrier de relances enregistré." };
}

// ---------- Retours ----------

function feedbackFields(fd: FormData) {
  const rating = f(fd, "rating");
  return {
    clientId: fd.get("clientId"),
    orderId: fd.get("orderId"),
    date: fd.get("date"),
    channel: fd.get("channel"),
    type: fd.get("type"),
    comment: fd.get("comment"),
    author: fd.get("author"),
    rating: rating ? Number(rating) : null,
    action: fd.get("action"),
    actionOwner: fd.get("actionOwner"),
    actionDueDate: fd.get("actionDueDate") || null,
    actionStatus: fd.get("actionStatus"),
  };
}

export async function saveFeedbackAction(_p: FormState, fd: FormData): Promise<FormState> {
  const { userId } = await requireUser();
  const id = f(fd, "id");
  const r = await run(() => (id ? updateFeedback(prisma, userId, id, feedbackFields(fd)) : createFeedback(prisma, userId, feedbackFields(fd))));
  if (r?.error) return r;
  refresh();
  return { ok: id ? "Retour mis à jour." : "Retour enregistré." };
}

// ---------- Notifications ----------

export async function markAllReadAction() {
  const { userId } = await requireUser();
  await markRead(prisma, userId);
  refresh();
}

/** Ouvre une notification : la marque comme lue puis va vers l'élément concerné. */
export async function openNotificationAction(fd: FormData) {
  const { userId } = await requireUser();
  const n = await prisma.notification.findFirst({ where: { id: f(fd, "id"), userId } });
  if (!n) redirect("/notifications");
  await markRead(prisma, userId, n.id);
  refresh();
  redirect(n.link.startsWith("/") ? n.link : "/");
}

const subscriptionSchema = z.object({
  endpoint: z.string().url().max(1000),
  keys: z.object({ p256dh: z.string().min(10).max(200), auth: z.string().min(10).max(100) }),
});

export async function savePushSubscriptionAction(raw: unknown, userAgent: string) {
  const { userId } = await requireUser();
  const sub = subscriptionSchema.parse(raw);
  await prisma.pushSubscription.upsert({
    where: { endpoint: sub.endpoint },
    update: { userId, p256dh: sub.keys.p256dh, auth: sub.keys.auth, userAgent: userAgent.slice(0, 200) },
    create: { userId, endpoint: sub.endpoint, p256dh: sub.keys.p256dh, auth: sub.keys.auth, userAgent: userAgent.slice(0, 200) },
  });
  refresh();
  return { ok: true };
}

export async function removePushSubscriptionAction(endpoint: string) {
  const { userId } = await requireUser();
  await prisma.pushSubscription.deleteMany({ where: { userId, endpoint } });
  refresh();
  return { ok: true };
}

export async function sendTestPushAction() {
  const { userId } = await requireUser();
  if (!pushConfig()) return { error: "Les clés VAPID ne sont pas configurées sur le serveur." };
  const n = await prisma.notification.create({
    data: { userId, key: `test:${Date.now()}`, type: "TEST", title: "Notification de test", body: "Les notifications fonctionnent sur cet appareil.", link: "/notifications" },
  });
  const res = await pushNotifications(prisma, userId, [n]);
  refresh();
  return res.sent > 0 ? { ok: `Envoyée à ${res.sent} appareil(s).` } : { error: "Aucun appareil n'a reçu la notification." };
}
