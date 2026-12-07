import Link from "next/link";
import { requireUser } from "@/lib/auth/session";
import { ClientForm } from "../client-form";

export default async function NewClientPage() {
  await requireUser();
  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <Link href="/clients" className="text-sm text-brand underline">← Clients</Link>
      <h1 className="text-xl font-bold">Nouveau client</h1>
      <div className="card">
        <ClientForm />
      </div>
    </div>
  );
}
