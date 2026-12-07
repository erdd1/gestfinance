"use client";

import { useEffect } from "react";

/** Enregistre le service worker (notifications push, installation sur l'écran d'accueil). */
export function ServiceWorkerRegister() {
  useEffect(() => {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {});
    }
  }, []);
  return null;
}
