import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE } from "@/lib/session";

/**
 * Thin server-side proxy: /api/proxy/<path> -> NEXT_PUBLIC_API_BASE_URL/<path>
 * adding the Authorization header from the httpOnly session cookie.
 */
type Ctx = { params: Promise<{ path: string[] }> };

const jsonError = (status: number, code: string, message: string) =>
  NextResponse.json({ error: { code, message } }, { status, headers: { "cache-control": "no-store" } });

function sameOrigin(request: NextRequest): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

async function forward(request: NextRequest, ctx: Ctx) {
  const token = request.cookies.get(SESSION_COOKIE)?.value;
  if (!token) return jsonError(401, "UNAUTHORIZED", "Sign in again");

  const method = request.method;
  const hasBody = method !== "GET" && method !== "HEAD";
  // CSRF guard on top of SameSite=Lax: state-changing calls must come from our own pages.
  if (hasBody && !sameOrigin(request)) return jsonError(403, "FORBIDDEN", "Request blocked");

  const base = process.env.NEXT_PUBLIC_API_BASE_URL;
  if (!base) return jsonError(500, "CONFIG", "API is not configured");

  const { path } = await ctx.params;
  if (path.some((p) => p === "." || p === ".." || p === "")) return jsonError(400, "BAD_PATH", "Bad path");
  const target = `${base.replace(/\/+$/, "")}/${path.map(encodeURIComponent).join("/")}${request.nextUrl.search}`;

  let upstream: Response;
  try {
    upstream = await fetch(target, {
      method,
      headers: {
        authorization: `Bearer ${token}`,
        "content-type": request.headers.get("content-type") ?? "application/json",
      },
      body: hasBody ? await request.text() : undefined,
      cache: "no-store",
    });
  } catch {
    return jsonError(502, "UPSTREAM_UNAVAILABLE", "We could not reach the server. Please try again.");
  }

  const res = new NextResponse(await upstream.text(), {
    status: upstream.status,
    headers: {
      "content-type": upstream.headers.get("content-type") ?? "application/json",
      "cache-control": "no-store",
    },
  });
  if (upstream.status === 401) res.cookies.set(SESSION_COOKIE, "", { path: "/", maxAge: 0 });
  return res;
}

export { forward as GET, forward as POST, forward as PUT, forward as DELETE };
