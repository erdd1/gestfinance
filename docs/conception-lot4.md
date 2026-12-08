# Conception technique — Lot 4 : Pilotage

Relances clients, retours clients, alertes et notifications (in-app et push), bilan mensuel,
indicateur de santé financière, application installable (PWA).

## Relances (fidélisation)

- Quand une prestation ou une vente passe à **« Terminée / livrée »**, les relances sont programmées une
  seule fois : **J+2, J+7, J+30, J+60** par défaut (modifiable dans Paramètres), ou le calendrier propre à
  la prestation du catalogue. Pas de relance automatique pour une commission.
- Objectif proposé selon le délai (satisfaction, témoignage, service complémentaire, recommandation),
  modifiable sur chaque relance.
- Après le contact : date, canal, résultat, prochaine action et, si besoin, date de la relance suivante.
- Listes : en retard, aujourd'hui, à venir, terminées. Fiche client : dernier contact, prochaine relance.
- **Aucun message n'est envoyé au client** : ce sont des rappels pour le propriétaire (lien WhatsApp fourni).

## Retours clients

- Par prestation (commande) ou par client : date, canal, type (satisfaction, suggestion, difficulté,
  réclamation, demande de correction, témoignage, recommandation), commentaire, auteur, note 1 à 5.
- Action décidée : description, responsable (propriétaire ou prestataire), échéance, état.
- Filtres : client, activité, type, période, actions ouvertes. Statistiques : retours les plus fréquents,
  satisfaction moyenne, problèmes récurrents par prestation, prestations les mieux notées.

## Alertes et notifications

| Alerte | Déclencheur | Clé (une seule notification) |
|---|---|---|
| Étape en retard | échéance dépassée, étape non terminée, commande en cours | étape + échéance |
| Livraison en retard | date prévue dépassée, commande en cours | commande + date |
| Paiement en retard | reste à recevoir et échéance de paiement dépassée | commande + échéance |
| Budget proche du seuil | consommé ≥ seuil (80 % par défaut) sans dépasser | budget + mois |
| Budget dépassé | consommé > plafond (montant du dépassement) | budget + mois |
| Dépense supérieure au prévu | réel > prévu sur une ligne de charge | ligne de charge |
| Épargne / réserve en baisse | sortie d'argent d'une enveloppe Épargne ou Sécurité ; solde sous le seuil réglé | mouvement ; enveloppe + mois |
| Relance à faire | date de relance atteinte | relance |
| Bilan disponible | bilan du mois écoulé généré | mois |
| Objectif financier | **jamais d'alerte de retard** (progression affichée seulement) | — |

- Recalcul : à la navigation (au plus toutes les 5 minutes) et chaque jour à 8 h (heure du Cameroun)
  par la tâche planifiée `/api/cron` (Vercel Cron, protégée par `CRON_SECRET`).
- Notifications internes : cloche 🔔 avec compteur, page Notifications (ouvrir = marquer comme lu).
- **Web Push** (clés VAPID) : activé appareil par appareil, avec l'accord explicite de l'utilisateur.
  Les abonnements expirés sont supprimés automatiquement. Sur iPhone (iOS 16.4+), il faut d'abord
  ajouter l'application à l'écran d'accueil ; si le navigateur bloque les notifications, elles ne
  peuvent pas être garanties (les alertes restent visibles dans l'application).

## Bilan mensuel

- Généré le 1er du mois pour le mois écoulé (rattrapage des 3 derniers mois si besoin), figé en base,
  puis notifié. Le mois en cours est consultable en version provisoire.
- Contenu : revenus du business par activité et salaire séparés, entrées et sorties, dépenses pro,
  charges directes, retraits personnels, bénéfice du business (méthode indiquée), épargne et enveloppes,
  objectifs, créances et retards, comparaison avec le mois précédent, budgets dépassés, coûts anormaux,
  et un **résumé en langage simple** (points positifs, points à surveiller).

## Indicateur de santé financière

Six critères affichés avec leur explication (🟢 / 🟠 / 🔴) :
argent non réservé vs sorties mensuelles moyennes, charges à venir couvertes, paiements clients en retard,
budgets dépassés, résultat sur 90 jours, tendance des revenus.
**Stable** : aucun rouge et au plus un orange · **À surveiller** : un rouge ou deux oranges ·
**Fragile** : deux rouges ou plus, ou enveloppes supérieures au Wallet.
Présenté comme indicatif, jamais comme un diagnostic comptable certifié.
