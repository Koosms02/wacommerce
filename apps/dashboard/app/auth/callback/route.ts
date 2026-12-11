import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, STATE_COOKIE, safeReturnTo, sessionMaxAge } from "@/lib/session";

/**
 * POST /auth/callback (form_post from the auth service)
 * Fields: access_token, state, expires_in (optional).
 * Checks state, stores the token in an httpOnly cookie and continues to returnTo.
 */
export async function POST(request: NextRequest) {
  const fail = () => NextResponse.redirect(new URL("/auth/error", request.nextUrl.origin), 303);

  let saved: { state?: string; returnTo?: string } = {};
  try {
    saved = JSON.parse(request.cookies.get(STATE_COOKIE)?.value ?? "{}");
  } catch {
    return fail();
  }

  const form = await request.formData().catch(() => null);
  const token = form?.get("access_token");
  const state = form?.get("state");
  const expiresIn = form?.get("expires_in");

  if (!saved.state || typeof state !== "string" || state !== saved.state) return fail();
  if (typeof token !== "string" || token.split(".").length !== 3) return fail();

  const res = NextResponse.redirect(new URL(safeReturnTo(saved.returnTo), request.nextUrl.origin), 303);
  res.cookies.set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    path: "/",
    maxAge: sessionMaxAge(token, typeof expiresIn === "string" ? expiresIn : null),
  });
  res.cookies.set(STATE_COOKIE, "", { path: "/auth/callback", maxAge: 0 });
  return res;
}
