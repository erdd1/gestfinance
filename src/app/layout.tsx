import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "CyFinances",
  description: "Mon business et mes finances, au même endroit",
  robots: { index: false, follow: false },
  appleWebApp: { capable: true, title: "CyFinances", statusBarStyle: "default" },
  icons: {
    icon: [
      { url: "/logo.svg", type: "image/svg+xml" },
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
    ],
    apple: "/icons/apple-touch-icon.png",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#14213d",
  // Permet d'utiliser toute la hauteur de l'iPhone (barre d'accueil gérée avec env(safe-area-inset-bottom)).
  viewportFit: "cover",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="fr">
      <body className="min-h-dvh antialiased">{children}</body>
    </html>
  );
}
