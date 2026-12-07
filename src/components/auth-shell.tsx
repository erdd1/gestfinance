export function AuthShell({ title, step, children }: { title: string; step?: string; children: React.ReactNode }) {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-4 py-10">
      <div className="mb-6 text-center">
        <p className="text-sm font-semibold tracking-wide text-brand">GESTION PERSO</p>
        <h1 className="mt-1 text-2xl font-bold">{title}</h1>
        {step && <p className="mt-1 text-sm text-muted">Étape {step}</p>}
      </div>
      <div className="card">{children}</div>
    </main>
  );
}
