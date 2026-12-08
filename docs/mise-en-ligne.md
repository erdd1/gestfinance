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
4. Ouvrir **Environment Variables** et ajouter les variables de `.env.secrets-production`
   (astuce : copier tout le contenu du fichier et le coller dans le premier champ « Key » : Vercel les
   remplit toutes d'un coup) :
   `DATABASE_URL`, `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`, `CRON_SECRET`.
5. Cliquer **Deploy**. À chaque déploiement, la base est mise à jour automatiquement
   (`prisma migrate deploy` est lancé avant la compilation).

## 3. Créer ton compte (script, depuis ton ordinateur)

Le site n'a **pas de formulaire d'inscription** : seulement la connexion. Le compte unique se crée
une fois, dans le terminal, avec la base en ligne (`DATABASE_URL` de `.env.secrets-production`) :

```bash
NODE_NO_WARNINGS=1 npx tsx scripts/creer-compte.mts --env .env.secrets-production
```

1. Taper `oui`, puis ton e-mail et ton mot de passe (12 caractères minimum, il ne s'affiche pas).
2. Scanner le QR code affiché dans le terminal avec **Google Authenticator**, saisir le code à 6 chiffres.
3. **Noter les 10 codes de secours** affichés en lieu sûr (ils ne seront plus montrés).
4. Se connecter sur le site, puis saisir ton **vrai solde d'ouverture** (demandé à la première connexion).

Le script refuse de s'exécuter si un compte existe déjà.

## 4. Installer l'application sur le téléphone

- **Android (Chrome)** : ouvrir le site → menu ⋮ → **Installer l'application**.
- **iPhone (Safari)** : ouvrir le site → **Partager** → **Sur l'écran d'accueil**.
- Ouvrir CyFinances depuis l'icône → **Plus → Paramètres → Activer les notifications** → **Envoyer une notification de test**.

## Après la mise en ligne

- Chaque `git push` sur `main` redéploie automatiquement le site (et applique les migrations).
- La tâche quotidienne `/api/cron` est visible dans Vercel → Project → **Settings → Cron Jobs**.
- Sauvegarde : le plan gratuit de Neon permet de restaurer la base à un instant récent (fenêtre de
  quelques heures). Pour une vraie sauvegarde, exporter régulièrement la base (`pg_dump`).
