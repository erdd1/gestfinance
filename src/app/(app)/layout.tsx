import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/auth/session";
import { getOpening } from "@/lib/wallet/service";
import { logoutAction } from "@/app/actions/auth";
import { NavLinks } from "@/components/nav";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const { userId, email } = await requireUser();
  if (!(await getOpening(prisma, userId))) redirect("/configuration");

  return (
    <div className="min-h-dvh pb-20 md:pb-0">
      <header className="sticky top-0 z-20 border-b border-line bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-4 py-3">
          <span className="font-bold text-ink">Gestion Perso</span>
          <nav className="hidden md:block" aria-label="Navigation principale">
            <NavLinks variant="top" />
          </nav>
          <form action={logoutAction} className="flex items-center gap-3">
            <span className="hidden text-xs text-muted lg:inline">{email}</span>
            <button type="submit" className="text-sm text-muted underline hover:text-ink">Déconnexion</button>
          </form>
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-4 py-5">{children}</main>
      <nav
        className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-white md:hidden"
        aria-label="Navigation principale"
      >
        <NavLinks variant="bottom" />
      </nav>
    </div>
  );
}
