# Conception technique — Lot 3 : Trésorerie avancée

Enveloppes virtuelles, assistant de répartition, objectifs financiers, budgets.

## Enveloppes : une affectation interne, pas de l'argent en plus

- Le Wallet reste unique. Une enveloppe indique **à quoi est destinée** une partie de son solde.
- Solde d'une enveloppe = somme de ses mouvements (`EnvelopeMovement`, montants signés, jamais modifiés).
- **Argent non réservé = solde Wallet − total des enveloppes.** Toute affectation est limitée à l'argent non réservé ;
  une enveloppe ne devient jamais négative.
- Transfert entre enveloppes : ni revenu ni dépense, le solde Wallet ne change pas.
- Enveloppes proposées (modifiables) : Charges / engagements, Fonctionnement, Sécurité, Épargne,
  Rémunération personnelle, Réinvestissement, Obligations / imprévus. Mise en place sur demande, avec une
  explication en langage simple pour chacune.

## Assistant de répartition

- Chaque encaissement du business (paiement client, vente, commission) apparaît dans « à répartir ».
- Proposition calculée :
  1. **Réserve pour charges** (si l'encaissement est rattaché à une commande) dans « Charges / engagements » :
     part prorata `montant × charges prévues ÷ prix convenu`, ou tout le reste à payer si la commande est
     soldée ; jamais plus que les charges restant à payer et non encore réservées.
     Ex. : 500 000 convenus, 150 000 de charges, acompte 100 000 → réserve 30 000.
  2. Puis les **règles du profil** dans l'ordre : pourcentage de la somme restante, ou montant fixe.
  3. Ce qui n'est pas réparti reste **libre**.
- La répartition ne porte **que sur la somme effectivement reçue** (jamais sur le reste à recevoir).
- Le propriétaire **accepte** (après ajustement éventuel des montants), **refuse** (l'argent reste libre)
  ou remet à plus tard. Rien n'est appliqué sans validation, et aucune répartition ne déclenche de paiement.
- Plusieurs **profils** (ex. « Standard », « Mois difficile »), un par défaut ; total des % ≤ 100.
- Présenté comme une aide à la décision, **pas un conseil comptable, fiscal ou financier certifié**.

## Liens avec le Wallet et les commandes

- Une sortie peut être **payée depuis une enveloppe** (imprévu, etc.) : prélèvement au plus du solde de
  l'enveloppe, le reste vient de l'argent non réservé.
- Payer une **charge de commande** consomme d'abord la réserve de cette commande.
- **Annuler** une opération Wallet annule aussi ses prélèvements (l'argent revient dans l'enveloppe) et la
  répartition qu'elle avait déclenchée. **Corriger** une dépense reprend son prélèvement au nouveau montant.
- Une répartition peut être annulée : les montants sont retirés des enveloppes (dans la limite de leur solde).

## Objectifs

- Nom, montant cible, date cible facultative, priorité, enveloppe.
- Montant mis de côté = mouvements de l'enveloppe rattachés à l'objectif (contributions − retraits).
- Progression affichée ; **aucune alerte de retard** (choix du propriétaire).

## Budgets

- Budget **mensuel** (renouvelé chaque mois, report facultatif du reste du mois précédent) ou sur
  **période fixe**, pour une ou plusieurs catégories de sortie.
- Consommé = sorties de ces catégories sur la période − annulations.
- Niveaux : OK, **seuil** atteint (80 % par défaut, réglable), **dépassé** (avec le montant du dépassement).
- Budgets **professionnels** (dépenses pro, autres sorties) et **personnels** (retraits perso) séparés.
- Les notifications (in-app et push) liées aux seuils arrivent au lot 4 ; le lot 3 affiche les états.
