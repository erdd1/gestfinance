"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const TOP_LINKS: { href: string; label: string; also?: string[] }[] = [
  { href: "/", label: "Tableau de bord" },
  { href: "/commandes", label: "Commandes" },
  { href: "/clients", label: "Clients" },
  { href: "/operations", label: "Opérations" },
  { href: "/enveloppes", label: "Enveloppes", also: ["/repartition"] },
  { href: "/budgets", label: "Budgets" },
  { href: "/objectifs", label: "Objectifs" },
  { href: "/menu", label: "Plus", also: ["/catalogue", "/categories", "/parametres", "/relances", "/retours", "/bilans"] },
];

const BOTTOM_LINKS = [
  { href: "/", label: "Accueil", icon: "◧" },
  { href: "/commandes", label: "Commandes", icon: "☰" },
  { href: "/operations", label: "Opérations", icon: "⇅" },
  { href: "/enveloppes", label: "Enveloppes", icon: "✉", also: ["/repartition"] },
  { href: "/menu", label: "Plus", icon: "⋯", also: ["/clients", "/budgets", "/objectifs", "/catalogue", "/categories", "/parametres", "/relances", "/retours", "/bilans"] },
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
    <ul className="grid grid-cols-5">
      {BOTTOM_LINKS.map((l) => (
        <li key={l.href}>
          <Link
            href={l.href}
            aria-current={isActive(l.href, l.also) ? "page" : undefined}
            className={`flex flex-col items-center gap-0.5 py-2 text-xs ${isActive(l.href, l.also) ? "text-brand" : "text-muted"}`}
          >
            <span aria-hidden className="text-lg leading-none">{l.icon}</span>
            {l.label}
          </Link>
        </li>
      ))}
    </ul>
  );
}
