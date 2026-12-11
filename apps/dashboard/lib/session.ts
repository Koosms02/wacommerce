/**
 * Session cookie helpers shared by proxy.ts and the auth route handlers.
 * The access token lives only in an httpOnly cookie; browser JavaScript never sees it.
 */
export const SESSION_COOKIE = "session";
export const STATE_COOKIE = "auth_state";

const DEFAULT_SESSION_SECONDS = 60 * 60;
const MAX_SESSION_SECONDS = 12 * 60 * 60;

/** Read `exp` (seconds) from a JWT without verifying it. API Gateway does the verifying. */
export function tokenExpiry(token: string): number | null {
  try {
    const payload = token.split(".")[1];
    if (!payload) return null;
    const json = atob(payload.replace(/-/g, "+").replace(/_/g, "/"));
    const exp = JSON.parse(json).exp;
    return typeof exp === "number" ? exp : null;
  } catch {
    return null;
  }
}

/** Optimistic check used for redirects: present and not about to expire. */
export function isSessionUsable(token: string | undefined): boolean {
  if (!token) return false;
  const exp = tokenExpiry(token);
  return exp === null || exp * 1000 > Date.now() + 30_000;
}

/** How long the session cookie should live, capped at 12 hours. */
export function sessionMaxAge(token: string, expiresIn?: string | null): number {
  const fromParam = expiresIn ? Number.parseInt(expiresIn, 10) : NaN;
  const exp = tokenExpiry(token);
  const fromToken = exp ? exp - Math.floor(Date.now() / 1000) : NaN;
  const seconds = Number.isFinite(fromParam) ? fromParam : Number.isFinite(fromToken) ? fromToken : DEFAULT_SESSION_SECONDS;
  return Math.max(0, Math.min(seconds, MAX_SESSION_SECONDS));
}

/** Only allow same-site relative paths, so login cannot redirect to another site. */
export function safeReturnTo(value: string | null | undefined): string {
  if (!value || !value.startsWith("/") || value.startsWith("//") || value.startsWith("/\\")) {
    return "/onboarding";
  }
  return value;
}

export function loginPath(returnTo: string): string {
  return `/auth/login?returnTo=${encodeURIComponent(returnTo)}`;
}
