import Link from "next/link";
import { requireUser } from "@/lib/auth/session";

const ITEMS = [
  { href: "/clients", label: "Clients", hint: "Fiches clients, historique, créances" },
  { href: "/budgets", label: "Budgets", hint: "Plafonds de dépenses par catégorie, alertes de seuil" },
  { href: "/objectifs", label: "Objectifs", hint: "Épargne et projets, progression" },
  { href: "/relances", label: "Relances clients", hint: "Rappels de suivi après chaque prestation" },
  { href: "/retours", label: "Retours clients", hint: "Satisfaction, réclamations, actions d'amélioration" },
  { href: "/bilans", label: "Bilans mensuels", hint: "Synthèse de chaque mois, points positifs et risques" },
  { href: "/notifications", label: "Notifications", hint: "Alertes : retards, budgets, réserves, relances" },
  { href: "/repartition", label: "Assistant de répartition", hint: "Répartir les encaissements entre les enveloppes" },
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
