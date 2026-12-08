/**
 * Création du compte propriétaire de CyFinances (le site n'a pas de formulaire d'inscription).
 *
 * Base en ligne (Neon) :  npx tsx scripts/creer-compte.mts --env .env.secrets-production
 * Base locale (Docker) :  npx tsx scripts/creer-compte.mts
 *
 * Le script demande l'e-mail et le mot de passe (saisie invisible), affiche le QR code à scanner avec
 * Google Authenticator, vérifie le code, puis crée le compte et affiche les 10 codes de secours.
 * Il refuse de créer un second compte : l'application n'a qu'un seul propriétaire.
 */
import { config } from "dotenv";
import readline from "node:readline";
import QRCode from "qrcode";

const envIndex = process.argv.indexOf("--env");
const envFile = envIndex > -1 ? process.argv[envIndex + 1] : ".env";
config({ path: envFile, override: true, quiet: true });

const url = process.env.DATABASE_URL;
if (!url) {
  console.error(`DATABASE_URL est vide dans ${envFile}.`);
  process.exit(1);
}

// ---------- Saisie dans le terminal (mot de passe invisible) ----------
const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: Boolean(process.stdin.isTTY) });
let muted = false;
const rlOut = rl as unknown as { _writeToOutput: (s: string) => void; output: NodeJS.WriteStream };
rlOut._writeToOutput = (s: string) => {
  if (!muted) rlOut.output.write(s);
};
function ask(question: string, hidden = false): Promise<string> {
  return new Promise((resolve) => {
    // La question est écrite par readline lui-même (sinon il l'efface en redessinant la ligne),
    // puis la saisie est masquée si besoin.
    muted = false;
    rl.question(question, (answer) => {
      if (hidden) process.stdout.write("\n");
      muted = false;
      resolve(answer.trim());
    });
    muted = hidden;
  });
}

function fail(message: string): never {
  console.error(`\n✗ ${message}`);
  rl.close();
  process.exit(1);
}

// ---------- Déroulé ----------
const host = new URL(url).hostname;
const online = !/^(localhost|127\.0\.0\.1)$/.test(host);
console.log("\n=== CyFinances — création du compte propriétaire ===\n");
console.log(`Base de données : ${online ? "EN LIGNE" : "locale"} (${host.replace(/^[^.]+\./, "…")})`);

// Import après le chargement de DATABASE_URL (le client de base de données le lit au démarrage).
const { prisma } = await import("../src/lib/db.ts");
const { createOwnerAccount, ownerExists, validateOwnerInput, OwnerError } = await import("../src/lib/auth/owner.ts");
const { generateTotpSecret, otpauthUri } = await import("../src/lib/totp.ts");

if (await ownerExists(prisma)) fail("Un compte existe déjà dans cette base : l'application n'a qu'un seul propriétaire.");
if ((await ask(`Créer le compte dans cette base ? Tapez « oui » pour continuer : `)).toLowerCase() !== "oui") fail("Annulé.");

const email = await ask("\nAdresse e-mail : ");
console.log("Mot de passe : 12 caractères minimum (la saisie reste invisible).");
const password = await ask("Mot de passe : ", true);
const confirm = await ask("Confirmez le mot de passe : ", true);
try {
  validateOwnerInput(email, password, confirm);
} catch (e) {
  fail((e as Error).message);
}

const secret = generateTotpSecret();
// Nom distinct dans Google Authenticator pour ne pas confondre avec un compte de test local.
const uri = otpauthUri(secret, email.trim().toLowerCase(), online ? "CyFinances" : "CyFinances local");
console.log("\nScannez ce QR code avec Google Authenticator (bouton + → Scanner un code QR) :\n");
console.log(await QRCode.toString(uri, { type: "terminal", small: true }));
console.log(`Si le scan ne marche pas, saisissez cette clé à la main : ${secret.replace(/(.{4})/g, "$1 ").trim()}\n`);

let result: Awaited<ReturnType<typeof createOwnerAccount>> | null = null;
for (let attempt = 1; attempt <= 3 && !result; attempt++) {
  const code = await ask("Code à 6 chiffres affiché par Google Authenticator : ");
  try {
    result = await createOwnerAccount(prisma, { email, password, confirm, totpSecret: secret, totpCode: code });
  } catch (e) {
    if (!(e instanceof OwnerError) || attempt === 3) fail((e as Error).message);
    console.log(`  ${(e as Error).message} Réessayez (le code change toutes les 30 secondes).`);
  }
}

console.log(`\n✓ Compte créé pour ${result!.email}, double authentification activée.\n`);
console.log("Vos 10 codes de secours (chacun sert UNE fois si vous perdez votre téléphone).");
console.log("Notez-les maintenant en lieu sûr : ils ne seront plus jamais affichés.\n");
for (const c of result!.backupCodes) console.log(`   ${c}`);
console.log("\nEnsuite : ouvrez l'application, connectez-vous, puis saisissez votre solde d'ouverture.\n");

rl.close();
await prisma.$disconnect();
