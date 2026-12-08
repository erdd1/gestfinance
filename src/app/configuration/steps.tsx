"use client";

import { useActionState, useState } from "react";
import { useRouter } from "next/navigation";
import { confirmTotpSetupAction, setupAccountAction } from "@/app/actions/auth";
import { setOpeningAction } from "@/app/actions/wallet";
import { ActionForm, FormMessage, SubmitButton } from "@/components/form";
import { BackupCodesList } from "@/components/backup-codes";
import { PasswordInput } from "@/components/password-input";

export function AccountStep({ resume, needsToken }: { resume: boolean; needsToken: boolean }) {
  const [state, action, pending] = useActionState(setupAccountAction, undefined);
  return (
    <ActionForm action={action} pending={pending} className="space-y-4">
      {resume && (
        <p className="text-sm text-muted">
          Un compte a été créé mais la double authentification n&apos;a pas été activée. Saisissez les mêmes identifiants
          pour continuer.
        </p>
      )}
      {needsToken && (
        <div>
          <label className="label" htmlFor="setupToken">Jeton de configuration</label>
          <input id="setupToken" name="setupToken" type="password" required className="field" />
        </div>
      )}
      <div>
        <label className="label" htmlFor="email">Adresse e-mail</label>
        <input id="email" name="email" type="email" autoComplete="email" required className="field" />
      </div>
      <div>
        <label className="label" htmlFor="password">Mot de passe</label>
        <PasswordInput
          id="password"
          name="password"
          autoComplete={resume ? "current-password" : "new-password"}
          minLength={resume ? undefined : 12}
          required
          className="field"
        />
        {!resume && <p className="mt-1 text-xs text-muted">12 caractères minimum. Une phrase facile à retenir fonctionne bien.</p>}
      </div>
      {!resume && (
        <div>
          <label className="label" htmlFor="confirm">Confirmer le mot de passe</label>
          <PasswordInput id="confirm" name="confirm" autoComplete="new-password" required className="field" />
        </div>
      )}
      <FormMessage state={state} />
      <SubmitButton>Continuer</SubmitButton>
    </ActionForm>
  );
}

/**
 * Étapes 2 et 3 dans un seul composant : l'activation du TOTP change le cookie de session, ce qui
 * rafraîchit la page côté serveur. Garder le même composant conserve l'affichage des codes de secours.
 */
export function SetupFlow({
  mode,
  qr,
  secret,
  today,
}: {
  mode: "totp" | "opening";
  qr?: string;
  secret?: string;
  today: string;
}) {
  const [state, action, pending] = useActionState(confirmTotpSetupAction, undefined);
  const [saved, setSaved] = useState(false);
  const [acknowledged, setAcknowledged] = useState(false);
  const router = useRouter();

  if (state?.codes && !acknowledged) {
    return (
      <div className="space-y-4">
        <h2 className="font-semibold">Codes de secours</h2>
        <p className="text-sm">
          Double authentification activée. Voici vos <strong>10 codes de secours</strong>. Chacun permet de vous connecter
          une seule fois si vous perdez votre téléphone. <strong>Notez-les maintenant</strong> : ils ne seront plus
          affichés.
        </p>
        <BackupCodesList codes={state.codes} />
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" checked={saved} onChange={(e) => setSaved(e.target.checked)} className="mt-1" />
          J&apos;ai noté mes codes de secours en lieu sûr.
        </label>
        <button
          type="button"
          disabled={!saved}
          className="btn-primary w-full"
          onClick={() => {
            setAcknowledged(true);
            router.refresh();
          }}
        >
          Continuer
        </button>
      </div>
    );
  }

  if (mode === "opening") return <OpeningStep today={today} />;

  return (
    <ActionForm action={action} pending={pending} className="space-y-4">
      <h2 className="font-semibold">Double authentification</h2>
      <ol className="list-decimal space-y-1 pl-5 text-sm">
        <li>Ouvrez Google Authenticator (ou une application compatible) sur votre téléphone.</li>
        <li>Ajoutez un compte en scannant ce QR code.</li>
        <li>Saisissez le code à 6 chiffres affiché.</li>
      </ol>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={qr} alt="QR code à scanner avec Google Authenticator" width={220} height={220} className="mx-auto" />
      <details className="text-sm text-muted">
        <summary className="cursor-pointer">Impossible de scanner ? Saisir la clé manuellement</summary>
        <p className="mt-2 break-all rounded bg-surface p-2 font-mono text-ink" data-testid="totp-secret">{secret}</p>
      </details>
      <div>
        <label className="label" htmlFor="code">Code à 6 chiffres</label>
        <input
          id="code"
          name="code"
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="[0-9 ]{6,7}"
          maxLength={7}
          required
          className="field text-center text-xl tracking-[0.4em]"
        />
      </div>
      <FormMessage state={state} />
      <SubmitButton pendingText="Vérification…">Activer</SubmitButton>
    </ActionForm>
  );
}

function OpeningStep({ today }: { today: string }) {
  const [state, action, pending] = useActionState(setOpeningAction, undefined);
  return (
    <ActionForm action={action} pending={pending} className="space-y-4">
      <h2 className="font-semibold">Solde d&apos;ouverture</h2>
      <input type="hidden" name="redirectTo" value="/" />
      <p className="text-sm text-muted">
        Indiquez l&apos;argent dont vous disposez aujourd&apos;hui (tous moyens confondus : espèces, Mobile Money,
        banque). Ce montant sert de point de départ au Wallet : <strong>ce n&apos;est pas un revenu</strong>.
      </p>
      <div>
        <label className="label" htmlFor="amount">Montant (FCFA)</label>
        <input id="amount" name="amount" inputMode="numeric" required placeholder="0" className="field tabular" />
      </div>
      <div>
        <label className="label" htmlFor="date">Date</label>
        <input id="date" name="date" type="date" defaultValue={today} required className="field" />
      </div>
      <FormMessage state={state} />
      <SubmitButton>Terminer la configuration</SubmitButton>
    </ActionForm>
  );
}
