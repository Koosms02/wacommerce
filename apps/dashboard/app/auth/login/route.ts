import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, STATE_COOKIE, safeReturnTo, sessionMaxAge } from "@/lib/session";

/**
 * GET /auth/login?returnTo=/path
 * Sends the seller to our auth service. The auth service must POST back to
 * /auth/callback (form_post) with access_token, state and optionally expires_in.
 */
export async function GET(request: NextRequest) {
  // TESTING ONLY: `npm run dev:token` puts a real signed token in .env.local.
  // Only honoured by `next dev`; production builds never read DEV_ACCESS_TOKEN.
  const devToken = process.env.NODE_ENV === "development" ? process.env.DEV_ACCESS_TOKEN : undefined;
  if (devToken) {
    const returnTo = safeReturnTo(request.nextUrl.searchParams.get("returnTo"));
    const res = NextResponse.redirect(new URL(returnTo, request.nextUrl.origin));
    res.cookies.set(SESSION_COOKIE, devToken, {
      httpOnly: true,
      secure: true,
      sameSite: "lax",
      path: "/",
      maxAge: sessionMaxAge(devToken),
    });
    return res;
  }

  const loginUrl = process.env.NEXT_PUBLIC_AUTH_LOGIN_URL;
  if (!loginUrl) {
    return new NextResponse("Sign-in is not configured (NEXT_PUBLIC_AUTH_LOGIN_URL).", { status: 500 });
  }
  const state = crypto.randomUUID();
  const returnTo = safeReturnTo(request.nextUrl.searchParams.get("returnTo"));

  const url = new URL(loginUrl);
  url.searchParams.set("redirect_uri", new URL("/auth/callback", request.nextUrl.origin).toString());
  url.searchParams.set("response_mode", "form_post");
  url.searchParams.set("state", state);

  const res = NextResponse.redirect(url);
  // SameSite=None so the cookie is sent on the auth service's cross-site POST back to us.
  res.cookies.set(STATE_COOKIE, JSON.stringify({ state, returnTo }), {
    httpOnly: true,
    secure: true,
    sameSite: "none",
    path: "/auth/callback",
    maxAge: 600,
  });
  return res;
}
