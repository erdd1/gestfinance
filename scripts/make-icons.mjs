// Génère les icônes de l'application installable (PWA) à partir de public/logo.svg (aussi utilisé comme favicon).
// Usage : node scripts/make-icons.mjs
import { readFileSync } from "node:fs";
import sharp from "sharp";

const logo = readFileSync("public/logo.svg", "utf8");

// Version « pleine page » (sans coins arrondis) : iOS et Android arrondissent eux-mêmes l'icône.
const fullBleed = logo.replace('rx="112"', 'rx="0"');

// Version « maskable » (Android) : le dessin est réduit à 80 % pour rester dans la zone de sécurité.
const bgRect = '<rect width="512" height="512" rx="112" fill="url(#bg)"/>';
const [head, body] = logo.split(bgRect);
const maskable = `${head}<rect width="512" height="512" fill="url(#bg)"/><g transform="translate(51.2 51.2) scale(0.8)">${body.replace("</svg>", "")}</g></svg>`;

// Badge de notification (Android) : silhouette blanche monochrome — pièce avec un F.
const badge = `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 96 96">
  <circle cx="48" cy="48" r="40" fill="#fff"/>
  <g fill="#000"><rect x="36" y="27" width="9" height="42" rx="2"/><rect x="36" y="27" width="27" height="9" rx="2"/><rect x="36" y="44" width="21" height="8" rx="2"/></g>
</svg>`;
const badgeMasked = await sharp(Buffer.from(badge)).resize(96).png().toBuffer();
// Le noir devient transparent : badge blanc sur fond transparent.
const { data, info } = await sharp(badgeMasked).raw().ensureAlpha().toBuffer({ resolveWithObject: true });
for (let i = 0; i < data.length; i += 4) if (data[i] < 128) data[i + 3] = 0;

await sharp(Buffer.from(logo)).resize(192).png().toFile("public/icons/icon-192.png");
await sharp(Buffer.from(logo)).resize(512).png().toFile("public/icons/icon-512.png");
await sharp(Buffer.from(maskable)).resize(512).png().toFile("public/icons/icon-maskable-512.png");
await sharp(Buffer.from(fullBleed)).resize(180).png().toFile("public/icons/apple-touch-icon.png");
await sharp(data, { raw: info }).png().toFile("public/icons/badge-96.png");
console.log("icônes générées");
