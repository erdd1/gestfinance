"use client";

import { useState } from "react";

export function BackupCodesList({ codes }: { codes: string[] }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="space-y-2">
      <ul className="grid grid-cols-2 gap-2 rounded-lg bg-surface p-3 font-mono text-sm" data-testid="backup-codes">
        {codes.map((c) => (
          <li key={c} className="text-center">{c}</li>
        ))}
      </ul>
      <button
        type="button"
        className="btn-secondary w-full"
        onClick={async () => {
          await navigator.clipboard.writeText(codes.join("\n"));
          setCopied(true);
        }}
      >
        {copied ? "Copiés ✓" : "Copier les codes"}
      </button>
    </div>
  );
}
