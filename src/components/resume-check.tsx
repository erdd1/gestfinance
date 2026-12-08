"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

/**
 * Quand l'application revient au premier plan après plus d'une minute en arrière-plan, la page est
 * rechargée côté serveur : si la session est verrouillée (code PIN) ou expirée, l'écran adapté s'affiche
 * au lieu de données restées à l'écran.
 */
export function ResumeCheck() {
  const router = useRouter();
  useEffect(() => {
    let hiddenAt = 0;
    const onChange = () => {
      if (document.visibilityState === "hidden") hiddenAt = Date.now();
      else if (hiddenAt && Date.now() - hiddenAt > 60_000) router.refresh();
    };
    document.addEventListener("visibilitychange", onChange);
    return () => document.removeEventListener("visibilitychange", onChange);
  }, [router]);
  return null;
}
