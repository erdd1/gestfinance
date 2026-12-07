import Link from "next/link";
import { requireUser } from "@/lib/auth/session";

const ITEMS = [
  { href: "/catalogue", label: "Catalogue", hint: "Prestations et produits, prix indicatifs, modèles d'étapes" },
  { href: "/categories", label: "Catégories", hint: "Catégories d'entrées et de sorties" },
  { href: "/parametres", label: "Paramètres", hint: "Solde d'ouverture, sécurité, journal" },
];

export default async function MenuPage() {
  await requireUser();
  return (
    <div className="space-y-3">
      <h1 className="text-xl font-bold">Plus</h1>
      <ul className="card divide-y divide-line p-0 sm:p-0">
        {ITEMS.map((i) => (
          <li key={i.href}>
            <Link href={i.href} className="block px-4 py-3 hover:bg-surface">
              <span className="font-medium">{i.label}</span>
              <span className="block text-xs text-muted">{i.hint}</span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
