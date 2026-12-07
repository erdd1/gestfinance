// Génère les icônes de l'application installable (PWA) à partir d'un SVG.
import sharp from "sharp";

const icon = (pad) => `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
  <rect width="512" height="512" rx="${pad ? 0 : 96}" fill="#14213d"/>
  <g transform="translate(256 256)">
    <rect x="-150" y="-100" width="300" height="200" rx="28" fill="#1d4ed8"/>
    <rect x="-150" y="-60" width="300" height="36" fill="#14213d" opacity="0.35"/>
    <circle cx="95" cy="40" r="26" fill="#ffffff"/>
    <text x="-118" y="62" font-family="Arial, Helvetica, sans-serif" font-size="64" font-weight="700" fill="#ffffff">F</text>
  </g>
</svg>`;
const badge = `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 96 96"><rect x="12" y="24" width="72" height="48" rx="8" fill="#fff"/><circle cx="66" cy="54" r="7" fill="#000" opacity="0"/></svg>`;

await sharp(Buffer.from(icon(false))).resize(192).png().toFile("public/icons/icon-192.png");
await sharp(Buffer.from(icon(false))).resize(512).png().toFile("public/icons/icon-512.png");
await sharp(Buffer.from(icon(true))).resize(512).png().toFile("public/icons/icon-maskable-512.png");
await sharp(Buffer.from(icon(true))).resize(180).png().toFile("public/icons/apple-touch-icon.png");
await sharp(Buffer.from(badge)).resize(96).png().toFile("public/icons/badge-96.png");
console.log("icônes générées");
