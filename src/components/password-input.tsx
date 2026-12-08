"use client";

import { useState } from "react";

/** Champ mot de passe avec un bouton pour afficher ou masquer la saisie. */
export function PasswordInput(props: Omit<React.ComponentProps<"input">, "type">) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="relative">
      <input {...props} type={visible ? "text" : "password"} className={`${props.className ?? "field"} pr-24`} />
      <button
        type="button"
        onClick={() => setVisible(!visible)}
        aria-label={visible ? "Masquer le mot de passe" : "Afficher le mot de passe"}
        aria-pressed={visible}
        className="absolute inset-y-0 right-0 flex items-center gap-1 px-3 text-sm text-brand hover:underline"
      >
        <span aria-hidden>{visible ? "🙈" : "👁"}</span>
        {visible ? "Masquer" : "Afficher"}
      </button>
    </div>
  );
}
