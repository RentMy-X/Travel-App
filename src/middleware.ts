import { NextResponse, type NextRequest } from "next/server";
import { PASS_COOKIE, passToken } from "@/lib/auth";

export async function middleware(request: NextRequest) {
  const code = process.env.APP_PASSCODE;
  if (!code) return NextResponse.next();
  const path = request.nextUrl.pathname;
  if (path === "/unlock" || path.startsWith("/api/keepalive")) return NextResponse.next();
  if (request.cookies.get(PASS_COOKIE)?.value === (await passToken(code))) return NextResponse.next();
  const url = request.nextUrl.clone();
  url.pathname = "/unlock";
  url.search = "";
  return NextResponse.redirect(url);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icon|apple-icon|manifest.webmanifest|.*\\.(?:png|jpg|jpeg|svg|webp)$).*)"],
};
