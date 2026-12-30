import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, publicReadEnabled, verifySession } from "@/lib/session-token";

// First line of defence only: it reads the role baked into the token.
// Pages and server actions re-check the live role from the database.

const PLAYER_PATHS = ["/matches/new"];
const ADMIN_PATHS = ["/admin"];

export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  // Pages for people without a session: signing in, the first admin, registering, and links from someone else.
  if (["/login", "/setup", "/join", "/reset"].includes(pathname)) return NextResponse.next();

  const session = await verifySession(request.cookies.get(SESSION_COOKIE)?.value);
  const toLogin = () => {
    const url = new URL("/login", request.url);
    url.searchParams.set("next", pathname + search);
    return NextResponse.redirect(url);
  };

  if (!session) {
    const needsAccount =
      !publicReadEnabled() ||
      PLAYER_PATHS.some((p) => pathname.startsWith(p)) ||
      ADMIN_PATHS.some((p) => pathname.startsWith(p));
    return needsAccount ? toLogin() : NextResponse.next();
  }

  if (ADMIN_PATHS.some((p) => pathname.startsWith(p)) && session.role !== "admin") {
    return NextResponse.redirect(new URL("/", request.url));
  }
  if (PLAYER_PATHS.some((p) => pathname.startsWith(p)) && session.role === "guest") {
    return NextResponse.redirect(new URL("/", request.url));
  }
  return NextResponse.next();
}

export const config = {
  // /backup and /api (the Android app) check credentials themselves; keeping proxy off them also
  // avoids proxy's 10 MB body buffer on restores and photo uploads. The privacy policy is public:
  // the Play Store listing links to it.
  matcher: ["/((?!_next/static|_next/image|backup/|api/|privacy-policy\\.html|favicon.ico|icon.svg|.*\\.(?:png|svg|jpg|ico|webmanifest)$).*)"],
};
