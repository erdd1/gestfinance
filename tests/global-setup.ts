import { execSync } from "node:child_process";

/** Applique les migrations sur la base de test avant les tests. */
export default function setup() {
  execSync("npx prisma migrate deploy", {
    stdio: "ignore",
    env: { ...process.env, DATABASE_URL: process.env.TEST_DATABASE_URL },
  });
}
