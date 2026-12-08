import { appVersion } from "@/lib/version";

/** Indique quelle version du code est en ligne (aucune donnée personnelle). */
export function GET() {
  return Response.json(appVersion(), { headers: { "Cache-Control": "no-store" } });
}
