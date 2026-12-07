import { timingSafeEqual } from "node:crypto";
import { prisma } from "@/lib/db";
import { pushNotifications, syncAlerts } from "@/lib/pilotage/alerts";

/**
 * Tâche planifiée quotidienne (Vercel Cron, 8 h au Cameroun) : génère le bilan du mois écoulé le 1er,
 * recalcule les alertes et envoie les notifications push. Protégée par CRON_SECRET.
 */
export const dynamic = "force-dynamic";

function authorized(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const given = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

export async function GET(request: Request) {
  if (!authorized(request)) return new Response("Non autorisé", { status: 401 });
  const users = await prisma.user.findMany({ where: { totpEnabled: true }, select: { id: true } });
  const results = [];
  for (const u of users) {
    const fresh = await syncAlerts(prisma, u.id);
    const push = await pushNotifications(prisma, u.id, fresh);
    results.push({ notifications: fresh.length, ...push });
  }
  return Response.json({ ok: true, results });
}
