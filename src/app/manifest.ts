import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "CyFinances",
    short_name: "CyFinances",
    description: "Mon business et mes finances, au même endroit",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#f6f7fa",
    theme_color: "#14213d",
    lang: "fr",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
