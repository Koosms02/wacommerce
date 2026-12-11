/**
 * TESTING ONLY: skip the email code while testing against the deployed stacks.
 *
 *   npm run dev:token                # seller "dev-seller-1"
 *   npm run dev:token -- dev-seller-2  # a second test seller (e.g. to check isolation)
 *
 * Signs a real 12-hour access token with the deployed KMS key (needs your AWS login:
 * profile developer_afri by default, or AWS_PROFILE) and writes it to
 * apps/dashboard/.env.local as DEV_ACCESS_TOKEN. With `npm run dev`, the dashboard's
 * "Sign in" then uses it directly. Production builds ignore DEV_ACCESS_TOKEN.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

process.env.AWS_PROFILE ||= "developer_afri";
process.env.AWS_REGION ||= "af-south-1";
process.env.SIGNING_KEY_ID ||= "alias/wacommerce-auth-signing";

const sellerId = process.argv[2] ?? "dev-seller-1";
if (!/^[A-Za-z0-9_.-]{1,128}$/.test(sellerId)) {
  console.error("Seller ID may only use letters, digits, _ . -");
  process.exit(1);
}

const envPath = fileURLToPath(new URL("../../../apps/dashboard/.env.local", import.meta.url));
const env = readFileSync(envPath, "utf8");
const loginUrl = env.match(/^NEXT_PUBLIC_AUTH_LOGIN_URL=(.+)$/m)?.[1]?.trim();
if (!loginUrl?.endsWith("/login")) {
  console.error("Set NEXT_PUBLIC_AUTH_LOGIN_URL=<AuthIssuer>/login in apps/dashboard/.env.local first.");
  process.exit(1);
}

// Imported after the env vars above are set (the KMS client reads them).
const { issueAccessToken } = await import("../src/tokens");
const token = await issueAccessToken({
  issuer: loginUrl.slice(0, -"/login".length),
  audience: "wacommerce-api",
  userId: sellerId,
  email: `${sellerId}@test.invalid`,
  ttlSeconds: 12 * 60 * 60,
});

const line = `DEV_ACCESS_TOKEN=${token}`;
const updated = /^DEV_ACCESS_TOKEN=.*$/m.test(env)
  ? env.replace(/^DEV_ACCESS_TOKEN=.*$/m, line)
  : `${env.trimEnd()}\n# TESTING ONLY (npm run dev:token): skips sign-in in \`npm run dev\`. Expires after 12 hours.\n${line}\n`;
writeFileSync(envPath, updated);

console.log(`Signed a 12-hour token for seller "${sellerId}" and saved it to apps/dashboard/.env.local.`);
console.log("Run `npm run dev`, then tap Sign in. If the dashboard was already running, sign out first (or clear cookies).");
