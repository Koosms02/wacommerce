import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, isSessionUsable, loginPath } from "./lib/session";

/**
 * Optimistic auth check: send visitors without a usable session to sign in.
 * Real verification happens at API Gateway on every API call.
 */
export function proxy(request: NextRequest) {
  // The landing page is public.
  if (request.nextUrl.pathname === "/") return NextResponse.next();
  const token = request.cookies.get(SESSION_COOKIE)?.value;
  if (isSessionUsable(token)) return NextResponse.next();
  const returnTo = request.nextUrl.pathname + request.nextUrl.search;
  return NextResponse.redirect(new URL(loginPath(returnTo), request.url));
}

export const config = {
  // Everything except auth routes, the API proxy (it answers 401 itself) and static files.
  matcher: ["/((?!auth|api|_next/static|_next/image|favicon.ico|.*\\.(?:png|jpg|jpeg|svg|webp|ico)$).*)"],
};
