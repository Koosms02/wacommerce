/** Read on every call so tests can change env vars. */
export function config() {
  return {
    audience: required("TOKEN_AUDIENCE"),
    fromEmail: required("FROM_EMAIL"),
    allowedRedirectUris: required("ALLOWED_REDIRECT_URIS")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean),
    tokenTtlSeconds: Number(process.env.TOKEN_TTL_SECONDS || 43200),
  };
}

export function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set`);
  return value;
}

/** How long codes live and how often they can be sent or tried. */
export const LIMITS = {
  codeTtlSeconds: 600,
  resendCooldownSeconds: 60,
  maxSendsPerHour: 5,
  maxAttemptsPerCode: 5,
} as const;
