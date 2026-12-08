import { NextResponse, type NextRequest } from "next/server";

/**
 * Contrôle « optimiste » : sans cookie de session, on renvoie vers la connexion.
 * La vraie vérification (session valide, second facteur, inactivité) est faite côté serveur
 * par requireUser() dans chaque page et chaque action.
 */
// /api/cron est protégée par son propre secret ; sw.js, le manifeste et les icônes sont publics (PWA).
const PUBLIC_PATHS = ["/connexion", "/configuration", "/api/cron", "/api/version", "/sw.js", "/manifest.webmanifest", "/icons", "/logo.svg", "/icon.svg"];

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const isPublic = PUBLIC_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`));
  if (!isPublic && !request.cookies.has("gp_session")) {
    return NextResponse.redirect(new URL("/connexion", request.url));
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|robots.txt).*)"],
};
