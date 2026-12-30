import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE } from "@/lib/auth";

/** Open to people who aren't logged in. Every other address asks for a login first. */
const OPEN = /^\/(login|unlock|offline|beta|privacy|delete-account|\.well-known\/assetlinks\.json|api\/health|api\/signups|join\/[\w-]+)$/;

/**
 * A first, quick check: no login on this phone at all. Whether the login is real, and whose, is checked by every page, action
 * and address itself (lib/riders.ts), because that needs the database.
 */
export async function middleware(request: NextRequest) {
  if (OPEN.test(request.nextUrl.pathname) || request.cookies.get(SESSION_COOKIE)?.value) {
    // The screen that is asked for, so that a rider gets back to it after the safety warning (rider() in lib/riders.ts).
    const headers = new Headers(request.headers);
    headers.set("x-path", request.nextUrl.pathname);
    return NextResponse.next({ request: { headers } });
  }
  const url = request.nextUrl.clone();
  url.pathname = "/login";
  url.search = "";
  return NextResponse.redirect(url);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icon|apple-icon|manifest.webmanifest|.*\\.(?:png|jpg|jpeg|svg|webp)$).*)"],
};
