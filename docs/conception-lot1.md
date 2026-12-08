# Conception technique — Lot 1 : Socle

Document de référence pour le lot 1. Les décisions de cadrage (devise XAF, e-mail + TOTP, 4 lots,
hébergement Vercel + Neon) sont figées et ne sont pas rediscutées ici.

## 1. Stack

| Élément | Choix |
|---|---|
| Framework | Next.js 16 (App Router, Server Actions), TypeScript |
| Style | Tailwind CSS 4, interface en français, mobile d'abord |
| Base de données | PostgreSQL 17 — Docker en local, **Neon** en production |
| ORM | Prisma 7 (dernière version stable) avec l'adaptateur `pg` |
| Mots de passe | bcrypt (coût 12) |
| TOTP | RFC 6238 (SHA-1, 6 chiffres, 30 s, tolérance ±1 pas) — compatible Google Authenticator |
| Tests | Vitest (règles de calcul + scénarios sur une vraie base) |

### Pourquoi Neon
Neon ne suspend ni ne supprime un projet pour inactivité : seule la puissance de calcul se met en
veille après 5 minutes sans requête et redémarre automatiquement à la requête suivante (quelques
centaines de millisecondes). Supabase gratuit met le projet en pause après une semaine sans activité :
écarté.

## 2. Modèle de données (lot 1)

- **User** — e-mail, hash du mot de passe, secret TOTP, `totpEnabled`, délai d'inactivité (minutes).
- **BackupCode** — 10 codes de secours, stockés hachés, utilisables une seule fois.
- **Session** — jeton aléatoire (seul son hash SHA-256 est en base), dernière activité, expiration.
- **SecurityEvent** — journal : connexion, échec, blocage, code de secours utilisé, modification du
  solde d'ouverture, correction/annulation d'opération.
- **Category** — nom, sens (entrée/sortie), **groupe** (voir §3), actif/inactif. Catégories système
  non supprimables.
- **Transaction** — sens, montant (entier XAF > 0), date, catégorie, description,
  `kind` (OUVERTURE / NORMALE / ANNULATION), lien `reverses` vers l'opération annulée.

Une opération n'est **jamais modifiée ni supprimée**. Corriger = créer une opération d'annulation
(même montant, sens inverse, catégorie identique) puis, si besoin, la nouvelle opération correcte.
Le solde est toujours **recalculé** à partir des opérations, jamais stocké.

## 3. Groupes de catégories

| Groupe | Sens | Compte dans |
|---|---|---|
| REVENU_PRO | entrée | Revenus du business |
| SALAIRE | entrée | Salaire (hors chiffre d'affaires) |
| AUTRE_REVENU | entrée | Autres revenus |
| DEPENSE_PRO | sortie | Dépenses professionnelles |
| RETRAIT_PERSO | sortie | Dépenses personnelles / retraits |
| AUTRE_SORTIE | sortie | Autres sorties (imprévus…) |
| OUVERTURE | entrée | Solde d'ouverture — jamais un revenu |

Catégories créées au démarrage : Paiement client, Vente de gadget, Commission (REVENU_PRO) ;
Salaire (SALAIRE) ; Autre revenu ; Internet, Transport, Matériel, Publicité, Sous-traitance
(DEPENSE_PRO) ; Dépense personnelle (RETRAIT_PERSO) ; Imprévu (AUTRE_SORTIE).

## 4. Règles de calcul (testées automatiquement)

- Solde Wallet = solde d'ouverture + Σ entrées − Σ sorties (annulations incluses, qui se compensent).
- Totaux d'une période : somme par groupe des opérations dont la date est dans la période, en
  comptant les annulations en négatif dans le groupe de l'opération annulée.
- Bénéfice du business (vision trésorerie) = REVENU_PRO − DEPENSE_PRO. Salaire, retraits et
  ouverture exclus. Libellé « avant impôts ».
- Comparaison : même calcul sur la période précédente de même durée.
- Montants : entiers, 1 ≤ montant ≤ 1 000 000 000 par opération ; affichage `1 250 000 FCFA`.

## 5. Sécurité

- Connexion en 2 temps : e-mail + mot de passe → code TOTP (ou code de secours).
- Blocage 15 minutes après 5 échecs en 15 minutes (par e-mail et par adresse IP), journalisé.
- Cookie de session `HttpOnly`, `SameSite=Lax`, `Secure` en production ; expiration après
  inactivité dans le navigateur (5 min par défaut, réglable) et durée maximale de 7 jours ; application installée sur l'écran d'accueil : pas d'expiration par inactivité (session glissante de 400 jours).
- Server Actions : vérification d'origine par Next.js (protection CSRF) + contrôle de session
  côté serveur à chaque action ; validation des entrées par Zod.
- En-têtes : CSP, `X-Frame-Options: DENY`, `noindex`.
- Secrets dans les variables d'environnement uniquement.

## 6. Écrans

1. **Création du compte** : pas d'inscription sur le site. Le script `scripts/creer-compte.mts`
   (e-mail, mot de passe, QR code TOTP + code, 10 codes de secours) crée le compte unique ; à la première
   connexion, l'écran « Bienvenue » demande le solde d'ouverture.
2. **Connexion** : e-mail + mot de passe, puis code à 6 chiffres.
3. **Tableau de bord** : solde Wallet, solde d'ouverture, revenus pro / salaire / autres,
   dépenses pro / retraits / autres, bénéfice du business, comparaison avec la période précédente,
   filtre mois / trimestre / année / personnalisé.
4. **Opérations** : liste filtrable, ajout d'entrée / de sortie, annulation et correction tracées.
5. **Catégories** : création, renommage, désactivation.
6. **Paramètres** : solde d'ouverture (modification journalisée), délai d'inactivité,
   régénération des codes de secours, journal de sécurité.
