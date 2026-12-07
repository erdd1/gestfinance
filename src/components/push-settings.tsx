"use client";

import { useEffect, useState } from "react";
import { removePushSubscriptionAction, savePushSubscriptionAction, sendTestPushAction } from "@/app/actions/pilotage";

function urlBase64ToUint8Array(base64: string) {
  const padding = "=".repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + padding).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from([...raw].map((c) => c.charCodeAt(0)));
}

type State = "loading" | "unsupported" | "denied" | "off" | "on";

/** Active les notifications push sur l'appareil courant (avec l'accord explicite de l'utilisateur). */
export function PushSettings({ publicKey, devices }: { publicKey: string | null; devices: number }) {
  const [state, setState] = useState<State>("loading");
  const [message, setMessage] = useState<{ ok?: string; error?: string } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    (async () => {
      if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) return setState("unsupported");
      if (Notification.permission === "denied") return setState("denied");
      const reg = await navigator.serviceWorker.register("/sw.js");
      const sub = await reg.pushManager.getSubscription();
      setState(sub ? "on" : "off");
    })().catch(() => setState("unsupported"));
  }, []);

  async function enable() {
    if (!publicKey) return;
    setBusy(true);
    setMessage(null);
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setState(permission === "denied" ? "denied" : "off");
        setMessage({ error: "Autorisation refusée : les notifications ne peuvent pas être affichées sur cet appareil." });
        return;
      }
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(publicKey) });
      await savePushSubscriptionAction(sub.toJSON(), navigator.userAgent);
      setState("on");
      setMessage({ ok: "Notifications activées sur cet appareil." });
    } catch (e) {
      setMessage({ error: `Activation impossible : ${(e as Error).message}` });
    } finally {
      setBusy(false);
    }
  }

  async function disable() {
    setBusy(true);
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.getSubscription();
    if (sub) {
      await removePushSubscriptionAction(sub.endpoint);
      await sub.unsubscribe();
    }
    setState("off");
    setMessage({ ok: "Notifications désactivées sur cet appareil." });
    setBusy(false);
  }

  async function test() {
    setBusy(true);
    setMessage(await sendTestPushAction());
    setBusy(false);
  }

  return (
    <div className="space-y-2" data-testid="push-settings">
      <p className="text-sm text-muted">
        Les alertes s&apos;affichent toujours dans l&apos;application (🔔). Vous pouvez aussi les recevoir sur ce téléphone ou cet
        ordinateur. {devices > 0 && <>Appareils abonnés : <strong>{devices}</strong>.</>}
      </p>
      {!publicKey ? (
        <p className="text-sm text-warn">Les clés VAPID ne sont pas configurées sur le serveur : notifications push indisponibles.</p>
      ) : state === "loading" ? (
        <p className="text-sm text-muted">Vérification…</p>
      ) : state === "unsupported" ? (
        <p className="text-sm text-warn">
          Ce navigateur ne gère pas les notifications push. Sur iPhone : ajoutez d&apos;abord l&apos;application à l&apos;écran
          d&apos;accueil (Partager → « Sur l&apos;écran d&apos;accueil »), puis ouvrez-la depuis l&apos;icône.
        </p>
      ) : state === "denied" ? (
        <p className="text-sm text-warn">Les notifications sont bloquées pour ce site : autorisez-les dans les réglages du navigateur.</p>
      ) : (
        <div className="flex flex-wrap gap-2">
          {state === "off" ? (
            <button type="button" className="btn-primary" disabled={busy} onClick={enable}>Activer les notifications sur cet appareil</button>
          ) : (
            <>
              <button type="button" className="btn-secondary" disabled={busy} onClick={test}>Envoyer une notification de test</button>
              <button type="button" className="btn-secondary" disabled={busy} onClick={disable}>Désactiver sur cet appareil</button>
            </>
          )}
        </div>
      )}
      {message?.ok && <p role="status" className="text-sm text-pos">{message.ok}</p>}
      {message?.error && <p role="alert" className="text-sm text-neg">{message.error}</p>}
    </div>
  );
}
