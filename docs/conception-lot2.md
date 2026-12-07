# Conception technique — Lot 2 : Activité

Clients, catalogue, commandes (prestations, ventes directes, commissions), étapes,
charges prévues/réelles, paiements partiels et remboursements.

## Principe central : le Wallet reste la seule source de vérité

Aucun montant « encaissé » ou « dépensé » n'est stocké sur une commande. Ils sont **calculés** à partir
des opérations Wallet rattachées :

| Lien | Signification | Calcul |
|---|---|---|
| `Transaction.orderId` | Paiement client (entrée) ou remboursement (sortie) | Encaissé = Σ entrées − Σ sorties |
| `Transaction.orderChargeId` | Dépense réelle d'une ligne de charge | Réel = Σ sorties − Σ entrées |

Conséquences :
- Pas de double comptage : payer une charge crée **une** sortie Wallet, rattachée à la charge.
- Annuler ou corriger une opération depuis le Wallet met automatiquement la commande à jour
  (l'annulation et la correction conservent les rattachements).
- Seul le montant effectivement reçu entre dans le Wallet : 500 000 convenus + acompte 100 000
  → Wallet +100 000, reste à recevoir 400 000.

## Modèle de données ajouté

- **Client** : identité, type, contacts (téléphone, WhatsApp, e-mail, adresse), premier contact, source,
  statut (prospect / client / inactif), préférences, notes, archivage.
- **CatalogItem** : nom, activité, description, prix indicatif, coût estimé, modèle d'étapes.
- **Order** : client, activité, élément du catalogue éventuel, intitulé, date, montant convenu,
  livraison prévue, échéance de paiement, statut, date de livraison réelle.
- **OrderStep** : titre, description, début, échéance, statut, notes, position.
- **OrderCharge** : libellé, catégorie de dépense, montant prévu, commentaire, imprévu.
- **OrderEvent** : historique (création, prix, délais, statut, étapes, charges, paiements).
- **Category.code** : identifie les catégories système (`OUVERTURE`, `SALAIRE`, `REMBOURSEMENT_CLIENT`).

## Règles

- **Statut de réalisation et statut de paiement sont indépendants** : une commande terminée peut rester
  partiellement payée.
- Une commande **annulée** ou au stade de **devis** ne crée pas de créance.
- **Remboursement** : sortie de catégorie système « Remboursement client », classée en revenus du business
  (elle les réduit), utilisable uniquement depuis une commande, jamais au-delà de l'encaissé.
- **Trop-perçu** : affiché sur la commande comme montant à rembourser.
- **Progression** = étapes terminées ÷ étapes × 100. Étape en retard : échéance dépassée et non terminée.
- **Livraison en retard** : livraison prévue dépassée, commande en attente / en cours / en pause.
- **Paiement en retard** : reste à recevoir > 0 et échéance de paiement dépassée.
- **Marges** : prévue = convenu − charges prévues ; réelle = convenu − charges payées (vision activité) ;
  encaissée = encaissé − charges payées (vision trésorerie).
- **Par activité** (tableau de bord, vision trésorerie sur la période) : revenus du business encaissés
  par activité de la commande + charges directes payées ; les revenus sans commande sont regroupés à part.
  Le total des revenus par activité égale le total « Revenus du business ».
- Un prospect passe automatiquement « client » à sa première commande (hors devis).
- **Vente directe** et **commission** se saisissent en une fois (commande livrée + coût + paiement),
  dans une seule transaction de base de données : tout ou rien.

## Hors lot 2 (lots suivants)

Retours clients, relances et fidélisation, notifications push et bilan mensuel (lot 4) ;
enveloppes, répartition, budgets et objectifs (lot 3).
