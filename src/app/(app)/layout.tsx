import Link from "next/link";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/auth/session";
import { getOpening } from "@/lib/wallet/service";
import { pushNotifications, syncIfStale, unreadCount } from "@/lib/pilotage/alerts";
import { logoutAction } from "@/app/actions/auth";
import { NavLinks } from "@/components/nav";
import { ServiceWorkerRegister } from "@/components/sw-register";
import { ResumeCheck } from "@/components/resume-check";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const { userId, email } = await requireUser();
  if (!(await getOpening(prisma, userId))) redirect("/configuration");

  // Alertes recalculées au plus toutes les 5 minutes ; l'envoi push se fait après la réponse.
  const fresh = await syncIfStale(prisma, userId);
  if (fresh.length) after(() => pushNotifications(prisma, userId, fresh));
  const unread = await unreadCount(prisma, userId);

  return (
    <div className="min-h-dvh pb-[calc(7rem+env(safe-area-inset-bottom))] lg:pb-0">
      <ServiceWorkerRegister />
      <ResumeCheck />
      <header className="sticky top-0 z-20 border-b border-line bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3">
          <Link href="/" className="flex items-center gap-2 font-bold text-ink">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/logo.svg" alt="" width={32} height={32} className="h-8 w-8" />
            CyFinances
          </Link>
          <nav className="hidden lg:block" aria-label="Navigation principale">
            <NavLinks variant="top" />
          </nav>
          <div className="flex items-center gap-3">
            <Link
              href="/notifications"
              className="relative rounded-lg px-2 py-1 text-lg text-muted hover:text-ink"
              aria-label={unread ? `${unread} notification(s) non lue(s)` : "Notifications"}
              data-testid="bell"
            >
              <span aria-hidden>🔔</span>
              {unread > 0 && (
                <span className="absolute -right-1 -top-1 min-w-5 rounded-full bg-neg px-1 text-center text-xs font-bold leading-5 text-white">
                  {unread > 99 ? "99+" : unread}
                </span>
              )}
            </Link>
            <form action={logoutAction} className="flex items-center gap-3">
              <span className="hidden text-xs text-muted xl:inline">{email}</span>
              <button type="submit" className="text-sm text-muted underline hover:text-ink">Déconnexion</button>
            </form>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-5">{children}</main>
      <nav
        className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-white/95 pb-[max(1.5rem,calc(env(safe-area-inset-bottom)+0.5rem))] shadow-[0_-4px_16px_rgba(20,33,61,0.06)] backdrop-blur lg:hidden"
        aria-label="Navigation principale"
      >
        <NavLinks variant="bottom" />
      </nav>
    </div>
  );
}
