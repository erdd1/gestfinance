import { execFileSync } from "node:child_process";
import { createECDH, randomBytes } from "node:crypto";
import { mkdtempSync, readFileSync } from "node:fs";
import { createServer, type Server } from "node:https";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { generateVAPIDKeys } from "web-push";
import { pushNotifications } from "@/lib/pilotage/alerts";
import { createOwner, prisma, resetDb } from "./helpers";

// Faux service push local en HTTPS (certificat autosigné, web-push n'utilise que HTTPS) :
// enregistre les requêtes reçues, répond 201 (ou 410 pour un abonnement expiré).
let server: Server;
let port = 0;
const received: { url: string; headers: Record<string, unknown>; bytes: number }[] = [];

beforeAll(async () => {
  const keys = generateVAPIDKeys();
  process.env.VAPID_PUBLIC_KEY = keys.publicKey;
  process.env.VAPID_PRIVATE_KEY = keys.privateKey;
  process.env.VAPID_SUBJECT = "mailto:test@gestion.test";
  const dir = mkdtempSync(join(tmpdir(), "push-test-"));
  execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-subj", "/CN=127.0.0.1", "-days", "1",
    "-keyout", join(dir, "key.pem"), "-out", join(dir, "cert.pem")], { stdio: "ignore" });
  process.env.NODE_TLS_REJECT_UNAUTHORIZED = "0";
  server = createServer({ key: readFileSync(join(dir, "key.pem")), cert: readFileSync(join(dir, "cert.pem")) }, (req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => {
      received.push({ url: req.url ?? "", headers: req.headers, bytes: Buffer.concat(chunks).length });
      res.statusCode = req.url?.includes("expire") ? 410 : 201;
      res.end();
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
  port = (server.address() as { port: number }).port;
});

afterAll(async () => {
  server.close();
  delete process.env.NODE_TLS_REJECT_UNAUTHORIZED;
  await prisma.$disconnect();
});

let userId: string;
beforeEach(async () => {
  await resetDb();
  received.length = 0;
  userId = (await createOwner()).id;
});

function fakeKeys() {
  const ecdh = createECDH("prime256v1");
  ecdh.generateKeys();
  return { p256dh: ecdh.getPublicKey().toString("base64url"), auth: randomBytes(16).toString("base64url") };
}

describe("notifications push", () => {
  it("envoie une notification chiffrée signée VAPID à chaque appareil, et supprime les abonnements expirés", async () => {
    await prisma.pushSubscription.create({ data: { userId, endpoint: `https://127.0.0.1:${port}/push/telephone`, ...fakeKeys() } });
    await prisma.pushSubscription.create({ data: { userId, endpoint: `https://127.0.0.1:${port}/push/expire`, ...fakeKeys() } });
    const n = await prisma.notification.create({ data: { userId, key: "test:1", type: "TEST", title: "Test", body: "Bonjour", link: "/" } });

    const res = await pushNotifications(prisma, userId, [n]);
    expect(res).toEqual({ sent: 1, failed: 1 });
    expect(received).toHaveLength(2);
    const ok = received.find((r) => r.url === "/push/telephone")!;
    expect(ok.headers["content-encoding"]).toBe("aes128gcm");
    expect(String(ok.headers.authorization)).toMatch(/^vapid t=.+, k=.+/);
    expect(ok.bytes).toBeGreaterThan(0);
    // L'abonnement expiré (410) est supprimé ; la notification est marquée comme envoyée.
    expect(await prisma.pushSubscription.count({ where: { userId } })).toBe(1);
    expect((await prisma.notification.findUniqueOrThrow({ where: { id: n.id } })).pushedAt).not.toBeNull();
  });
});
