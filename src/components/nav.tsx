"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const TOP_LINKS: { href: string; label: string; also?: string[] }[] = [
  { href: "/", label: "Tableau de bord" },
  { href: "/commandes", label: "Commandes" },
  { href: "/clients", label: "Clients" },
  { href: "/operations", label: "Opérations" },
  { href: "/caisses", label: "Caisses", also: ["/repartition"] },
  { href: "/budgets", label: "Budgets" },
  { href: "/objectifs", label: "Objectifs" },
  { href: "/menu", label: "Plus", also: ["/catalogue", "/categories", "/parametres", "/relances", "/retours", "/bilans"] },
];

/** Icônes dessinées (24 × 24, trait), identiques sur tous les téléphones. */
const ICONS: Record<string, React.ReactNode> = {
  home: (
    <>
      <path d="M3 10.5 12 3l9 7.5" />
      <path d="M5 9.5V20a1 1 0 0 0 1 1h4v-6h4v6h4a1 1 0 0 0 1-1V9.5" />
    </>
  ),
  orders: (
    <>
      <rect x="5" y="4" width="14" height="17" rx="2" />
      <path d="M9 4V3h6v1" />
      <path d="M9 10h6M9 14h6M9 18h4" />
    </>
  ),
  operations: (
    <>
      <path d="M19 7V5.5A1.5 1.5 0 0 0 17.5 4H5a2 2 0 0 0 0 4h14a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H5a2 2 0 0 1-2-2V6" />
      <path d="M20 12h-3.5a2 2 0 0 0 0 4H20" />
    </>
  ),
  caisses: (
    <>
      <rect x="3" y="8" width="18" height="12" rx="2.5" />
      <path d="M9 8V6a3 3 0 0 1 6 0v2" />
      <circle cx="12" cy="14" r="2" />
    </>
  ),
  more: (
    <>
      <circle cx="5" cy="12" r="1.6" fill="currentColor" />
      <circle cx="12" cy="12" r="1.6" fill="currentColor" />
      <circle cx="19" cy="12" r="1.6" fill="currentColor" />
    </>
  ),
};

// Barre du bas (téléphone) : libellés courts en anglais pour tenir sans se chevaucher.
const BOTTOM_LINKS = [
  { href: "/", label: "Home", icon: "home" },
  { href: "/commandes", label: "Orders", icon: "orders" },
  { href: "/operations", label: "Wallet", icon: "operations" },
  { href: "/caisses", label: "Caisses", icon: "caisses", also: ["/repartition"] },
  {
    href: "/menu",
    label: "More",
    icon: "more",
    also: ["/clients", "/budgets", "/objectifs", "/catalogue", "/categories", "/parametres", "/relances", "/retours", "/bilans", "/notifications"],
  },
];

export function NavLinks({ variant }: { variant: "top" | "bottom" }) {
  const pathname = usePathname();
  const isActive = (href: string, also: string[] = []) =>
    href === "/" ? pathname === "/" : [href, ...also].some((h) => pathname.startsWith(h));

  if (variant === "top") {
    return (
      <ul className="flex gap-1">
        {TOP_LINKS.map((l) => (
          <li key={l.href}>
            <Link
              href={l.href}
              aria-current={isActive(l.href, l.also) ? "page" : undefined}
              className={`rounded-lg px-2 py-2 text-sm font-medium ${
                isActive(l.href, l.also) ? "bg-brand/10 text-brand" : "text-muted hover:text-ink"
              }`}
            >
              {l.label}
            </Link>
          </li>
        ))}
      </ul>
    );
  }

  return (
    <ul className="grid grid-cols-5 pt-1">
      {BOTTOM_LINKS.map((l) => {
        const active = isActive(l.href, l.also);
        return (
          <li key={l.href} className="min-w-0">
            <Link
              href={l.href}
              aria-current={active ? "page" : undefined}
              className={`flex min-h-[3.25rem] min-w-0 flex-col items-center justify-center gap-0.5 text-xs font-semibold leading-tight ${
                active ? "text-brand" : "text-muted"
              }`}
            >
              <span className={`flex h-8 w-14 items-center justify-center rounded-full transition ${active ? "bg-brand/15" : ""}`}>
                <svg
                  viewBox="0 0 24 24"
                  width="26"
                  height="26"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={active ? 2.2 : 1.8}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden
                >
                  {ICONS[l.icon]}
                </svg>
              </span>
              <span className="max-w-full truncate whitespace-nowrap px-0.5">{l.label}</span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
