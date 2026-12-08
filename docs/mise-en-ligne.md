# Mise en ligne de CyFinances (Vercel + Neon)

Durée : environ 20 minutes. Coût : 0 FCFA (offres gratuites).

- **Neon** héberge la base de données PostgreSQL. Elle n'est jamais arrêtée ni supprimée pour inactivité :
  elle se met en veille après 5 minutes sans activité et redémarre seule à la requête suivante.
- **Vercel** héberge l'application et lance chaque jour à 8 h (heure du Cameroun) la tâche qui génère le bilan
  et envoie les notifications.
- Les deux sont placés à **Francfort**, la région la plus proche du Cameroun parmi celles proposées.

Les secrets de production sont déjà générés dans le fichier **`.env.secrets-production`** à la racine du
projet (exclu de git, à ne jamais partager). Deux valeurs sont à compléter : `DATABASE_URL` (étape 1) et
`VAPID_SUBJECT` (ton adresse e-mail précédée de `mailto:`).

## 1. Créer la base de données sur Neon

1. Aller sur <https://neon.tech> → **Sign up** (le plus simple : « Continue with GitHub »).
2. **Create project** :
   - Project name : `cyfinances`
   - Postgres version : **17**
   - Region : **AWS Europe Central 1 (Frankfurt)**
3. Sur le tableau de bord du projet, cliquer **Connect**.
4. **Désactiver « Connection pooling »**, puis copier l'URL affichée
   (elle commence par `postgresql://` et finit par `?sslmode=require`).
5. Coller cette URL dans `.env.secrets-production`, entre les guillemets de `DATABASE_URL=""`.

## 2. Déployer sur Vercel

1. Aller sur <https://vercel.com> → **Sign up** → « Continue with GitHub » (plan **Hobby**, gratuit).
2. **Add New… → Project** → importer le dépôt **erdd1/gestfinance**
   (si Vercel ne le voit pas : « Adjust GitHub App Permissions » et autoriser ce dépôt).
3. Framework : **Next.js** (détecté automatiquement). Ne rien changer aux commandes de build.
4. Ouvrir **Environment Variables** et ajouter les 7 variables de `.env.secrets-production`
   (astuce : copier tout le contenu du fichier et le coller dans le premier champ « Key » : Vercel les
   remplit toutes d'un coup) :
   `DATABASE_URL`, `SETUP_TOKEN`, `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`, `CRON_SECRET`.
5. Cliquer **Deploy**. À chaque déploiement, la base est mise à jour automatiquement
   (`prisma migrate deploy` est lancé avant la compilation).

## 3. Créer ton compte sur le site en ligne

1. Ouvrir l'adresse donnée par Vercel (ex. `https://gestfinance.vercel.app`).
2. Saisir le **jeton de configuration** (`SETUP_TOKEN` du fichier), ton e-mail et un mot de passe.
3. Scanner le QR code avec **Google Authenticator** sur ton téléphone, saisir le code.
4. **Noter les 10 codes de secours** en lieu sûr (papier, gestionnaire de mots de passe).
5. Saisir ton **vrai solde d'ouverture** : la base en ligne est vide, les données de test restent sur ton ordinateur.

## 4. Installer l'application sur le téléphone

- **Android (Chrome)** : ouvrir le site → menu ⋮ → **Installer l'application**.
- **iPhone (Safari)** : ouvrir le site → **Partager** → **Sur l'écran d'accueil**.
- Ouvrir CyFinances depuis l'icône → **Plus → Paramètres → Activer les notifications** → **Envoyer une notification de test**.

## Après la mise en ligne

- Chaque `git push` sur `main` redéploie automatiquement le site (et applique les migrations).
- La tâche quotidienne `/api/cron` est visible dans Vercel → Project → **Settings → Cron Jobs**.
- Sauvegarde : le plan gratuit de Neon permet de restaurer la base à un instant récent (fenêtre de
  quelques heures). Pour une vraie sauvegarde, exporter régulièrement la base (`pg_dump`).
