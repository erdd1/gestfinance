import { NextResponse, type NextRequest } from "next/server";

/**
 * Contrôle « optimiste » : sans cookie de session, on renvoie vers la connexion.
 * La vraie vérification (session valide, second facteur, inactivité) est faite côté serveur
 * par requireUser() dans chaque page et chaque action.
 */
// /api/cron est protégée par son propre secret ; sw.js, le manifeste et les icônes sont publics (PWA).
const PUBLIC_PATHS = ["/connexion", "/api/cron", "/api/version", "/sw.js", "/manifest.webmanifest", "/icons", "/logo.svg", "/icon.svg"];

const APP_SESSION_MS = 400 * 24 * 60 * 60_000;

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const isPublic = PUBLIC_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`));
  if (!isPublic && !request.cookies.has("gp_session")) {
    return NextResponse.redirect(new URL("/connexion", request.url));
  }
  const response = NextResponse.next();
  // Application installée : les cookies sont prolongés à chaque ouverture (la session en base l'est aussi).
  const token = request.cookies.get("gp_session")?.value;
  if (token && request.cookies.get("gp_app")?.value === "1" && !pathname.startsWith("/api/")) {
    const options = {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax" as const,
      path: "/",
      expires: new Date(Date.now() + APP_SESSION_MS),
    };
    response.cookies.set("gp_session", token, options);
    response.cookies.set("gp_app", "1", options);
  }
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|robots.txt).*)"],
};
