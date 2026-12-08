# CyFinances

<img src="public/logo.svg" alt="Logo CyFinances" width="96" height="96">

Application web personnelle de gestion du business et des finances (FCFA).

- **Lot 1 — Socle** : connexion sécurisée (mot de passe + Google Authenticator + codes de secours),
  solde d'ouverture, Wallet (entrées / sorties / annulations / corrections), catégories,
  tableau de bord par période, journal de sécurité. → [docs/conception-lot1.md](docs/conception-lot1.md)
- **Lot 2 — Activité** : clients (CRM), catalogue, commandes (prestations, ventes directes, commissions),
  étapes et progression, charges prévues/réelles, acomptes et remboursements, créances, retards,
  rentabilité par commande et par activité. → [docs/conception-lot2.md](docs/conception-lot2.md)
- **Lot 3 — Trésorerie avancée** : enveloppes virtuelles (argent affecté / libre), assistant de répartition
  des encaissements avec réserve pour charges, profils de répartition, objectifs d'épargne, budgets pro et
  perso avec seuils. → [docs/conception-lot3.md](docs/conception-lot3.md)
- **Lot 4 — Pilotage** : relances clients programmées à la livraison, retours clients et actions
  d'amélioration, alertes et notifications (in-app + push), bilan mensuel, indicateur de santé,
  application installable sur téléphone. → [docs/conception-lot4.md](docs/conception-lot4.md)

## Démarrer en local

Prérequis : Node.js 20+ et Docker.

```bash
docker run -d --name gestion-pg -e POSTGRES_USER=gestion -e POSTGRES_PASSWORD=gestion_dev_local -e POSTGRES_DB=gestion -p 5433:5432 postgres:17-alpine
docker exec gestion-pg psql -U gestion -c "CREATE DATABASE gestion_test;"
cp .env.example .env
npm install
npm run db:migrate
npm run dev
```

Créer le compte (il n'y a pas d'inscription sur le site) : `npx tsx scripts/creer-compte.mts --env .env`,
puis ouvrir http://localhost:3000, se connecter et saisir le solde d'ouverture.

## Tests

```bash
npm test
```

Tests unitaires des règles de calcul (montants, périodes, TOTP selon les vecteurs officiels RFC 6238,
solde et totaux) et tests d'intégration sur une vraie base PostgreSQL (`gestion_test`, vidée à chaque test) :
critères de recette du lot 1, annulations, corrections, sécurité des sessions, blocage des tentatives.

`npx tsx scripts/dev-totp.mts` affiche le code Google Authenticator du compte de la base **locale**
(outil de test, refuse toute base distante).

## Mise en ligne (Vercel + Neon)

Guide pas à pas : [docs/mise-en-ligne.md](docs/mise-en-ligne.md). Les migrations sont appliquées
automatiquement à chaque déploiement Vercel (script `vercel-build`), dans la région Francfort.

## Développement

Ne pas lancer `npm run build` pendant que `npm run dev` tourne : les deux partagent le dossier `.next`,
ce qui provoque une boucle de rechargement. En cas de souci : arrêter le serveur, supprimer `.next`, relancer.

## Règles clés

- Une opération n'est jamais modifiée ni supprimée : on l'annule (opération inverse) ou on la corrige
  (annulation + nouvelle opération liée). Tout est journalisé.
- Le solde est toujours recalculé : solde d'ouverture + entrées − sorties.
- Le solde d'ouverture n'est pas un revenu ; le salaire n'entre pas dans le résultat du business.
- Les montants encaissés et dépensés d'une commande sont calculés à partir des opérations Wallet
  rattachées : pas de double comptage, et une annulation dans le Wallet se répercute sur la commande.
