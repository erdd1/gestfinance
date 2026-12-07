/**
 * Outil de développement : affiche le code TOTP courant du compte de la base LOCALE,
 * pour tester la connexion sans téléphone. Refuse de s'exécuter en production.
 * Usage : npx tsx scripts/dev-totp.mts
 */
import "dotenv/config";
import pg from "pg";
import { totpCode } from "../src/lib/totp.ts";

const url = process.env.DATABASE_URL ?? "";
if (process.env.NODE_ENV === "production" || !/@(localhost|127\.0\.0\.1)[:/]/.test(url)) {
  console.error("Réservé à une base locale.");
  process.exit(1);
}

const client = new pg.Client({ connectionString: url });
await client.connect();
const { rows } = await client.query('SELECT "totpSecret" FROM "User" LIMIT 1');
await client.end();
if (!rows[0]) {
  console.error("Aucun compte.");
  process.exit(1);
}
console.log(totpCode(rows[0].totpSecret));
