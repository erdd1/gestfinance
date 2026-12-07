"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS = [
  { href: "/", label: "Tableau de bord", short: "Accueil", icon: "◧" },
  { href: "/operations", label: "Opérations", short: "Opérations", icon: "⇅" },
  { href: "/categories", label: "Catégories", short: "Catégories", icon: "▤" },
  { href: "/parametres", label: "Paramètres", short: "Réglages", icon: "⚙" },
];

export function NavLinks({ variant }: { variant: "top" | "bottom" }) {
  const pathname = usePathname();
  const isActive = (href: string) => (href === "/" ? pathname === "/" : pathname.startsWith(href));

  if (variant === "top") {
    return (
      <ul className="flex gap-1">
        {LINKS.map((l) => (
          <li key={l.href}>
            <Link
              href={l.href}
              aria-current={isActive(l.href) ? "page" : undefined}
              className={`rounded-lg px-3 py-2 text-sm font-medium ${
                isActive(l.href) ? "bg-brand/10 text-brand" : "text-muted hover:text-ink"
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
    <ul className="grid grid-cols-4">
      {LINKS.map((l) => (
        <li key={l.href}>
          <Link
            href={l.href}
            aria-current={isActive(l.href) ? "page" : undefined}
            className={`flex flex-col items-center gap-0.5 py-2 text-xs ${isActive(l.href) ? "text-brand" : "text-muted"}`}
          >
            <span aria-hidden className="text-lg leading-none">{l.icon}</span>
            {l.short}
          </Link>
        </li>
      ))}
    </ul>
  );
}
