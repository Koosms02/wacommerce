import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE } from "@/lib/session";

/** POST /auth/logout: clears the session cookie. */
export async function POST(request: NextRequest) {
  const res = NextResponse.redirect(new URL("/auth/signed-out", request.nextUrl.origin), 303);
  res.cookies.set(SESSION_COOKIE, "", { path: "/", maxAge: 0 });
  return res;
}
