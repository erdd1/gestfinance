"use client";

import { useActionState, useEffect, useState } from "react";
import { loginPasswordAction, loginSecondFactorAction, logoutAction } from "@/app/actions/auth";
import { ActionForm, FormMessage, SubmitButton } from "@/components/form";
import { PasswordInput } from "@/components/password-input";

export function PasswordForm() {
  const [state, action, pending] = useActionState(loginPasswordAction, undefined);
  return (
    <ActionForm action={action} pending={pending} className="space-y-4">
      <div>
        <label className="label" htmlFor="email">Adresse e-mail</label>
        <input id="email" name="email" type="email" autoComplete="username" required className="field" />
      </div>
      <div>
        <label className="label" htmlFor="password">Mot de passe</label>
        <PasswordInput id="password" name="password" autoComplete="current-password" required className="field" />
      </div>
      <FormMessage state={state} />
      <SubmitButton pendingText="Vérification…">Se connecter</SubmitButton>
    </ActionForm>
  );
}

export function SecondFactorForm() {
  const [state, action, pending] = useActionState(loginSecondFactorAction, undefined);
  const [backup, setBackup] = useState(false);
  const installedApp = useInstalledApp();
  return (
    <div className="space-y-4">
      <ActionForm action={action} pending={pending} className="space-y-4">
        <input type="hidden" name="installedApp" value={installedApp ? "1" : "0"} />
        {backup ? (
          <div>
            <label className="label" htmlFor="code">Code de secours</label>
            <input id="code" name="code" autoComplete="off" placeholder="XXXX-XXXX" required className="field text-center font-mono text-lg uppercase" />
            <p className="mt-1 text-xs text-muted">Chaque code de secours ne fonctionne qu&apos;une seule fois.</p>
          </div>
        ) : (
          <div>
            <label className="label" htmlFor="code">Code Google Authenticator</label>
            <input
              id="code"
              name="code"
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9 ]{6,7}"
              maxLength={7}
              required
              autoFocus
              className="field text-center text-xl tracking-[0.4em]"
            />
          </div>
        )}
        <FormMessage state={state} />
        <SubmitButton pendingText="Vérification…">Valider</SubmitButton>
      </ActionForm>
      <div className="flex items-center justify-between text-sm">
        <button type="button" className="text-brand underline" onClick={() => setBackup(!backup)}>
          {backup ? "Utiliser le code de l'application" : "Utiliser un code de secours"}
        </button>
        <form action={logoutAction}>
          <button type="submit" className="text-muted underline">Annuler</button>
        </form>
      </div>
    </div>
  );
}

/** Vrai quand la page est ouverte depuis l'icône de l'écran d'accueil (application installée), pas dans le navigateur. */
function useInstalledApp() {
  const [installed, setInstalled] = useState(false);
  useEffect(() => {
    const standalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- lecture unique de l'environnement du navigateur
    setInstalled(standalone);
  }, []);
  return installed;
}
