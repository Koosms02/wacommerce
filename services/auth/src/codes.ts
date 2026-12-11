import { createHmac, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { LIMITS } from "./config";
import { mailer } from "./mailer";
import { store } from "./store";
import { testLogin } from "./testLogin";

const nowSeconds = () => Math.floor(Date.now() / 1000);

function hashCode(code: string, salt: string): string {
  return createHmac("sha256", salt).update(code).digest("base64url");
}

export type RequestResult = "sent" | "recently_sent" | "limited" | "undeliverable";

/**
 * Sends a new 6-digit code, unless one went out less than a minute ago
 * or this email already had maxSendsPerHour codes this hour.
 * Sign-up and sign-in are the same flow: the response never says whether the email is known.
 */
export async function requestCode(email: string): Promise<RequestResult> {
  const now = nowSeconds();
  const prev = await store.getCode(email);

  if (prev && now - prev.sentAt < LIMITS.resendCooldownSeconds && prev.hash) return "recently_sent";

  const sameWindow = prev && now - prev.windowStart < 3600;
  const sendCount = sameWindow ? prev.sendCount : 0;
  if (sendCount >= LIMITS.maxSendsPerHour) return "limited";

  // Testing only: listed emails get the fixed test code and no email is sent.
  const fixedCode = testLogin.isTestEmail(email) ? await testLogin.code() : null;
  const code = fixedCode ?? String(randomInt(0, 1_000_000)).padStart(6, "0");
  const salt = randomBytes(16).toString("base64url");
  await store.putCode({
    email,
    hash: hashCode(code, salt),
    salt,
    codeExpiresAt: now + LIMITS.codeTtlSeconds,
    attempts: 0,
    sentAt: now,
    sendCount: sendCount + 1,
    windowStart: sameWindow ? prev.windowStart : now,
  });
  if (fixedCode) {
    console.warn(JSON.stringify({ event: "test_login_code_issued" }));
    return "sent";
  }
  try {
    await mailer.sendCode(email, code);
  } catch (err) {
    // Nothing was sent, so don't let the one-minute wait or the hourly count apply.
    await store.restoreCode(email, prev);
    // SES refuses some addresses outright (in the SES sandbox: any unverified address).
    if ((err as Error)?.name === "MessageRejected") return "undeliverable";
    throw err;
  }
  return "sent";
}

export type VerifyResult =
  | { ok: true; userId: string }
  | { ok: false; reason: "expired" | "too_many" | "wrong"; attemptsLeft?: number };

export async function verifyCode(email: string, code: string): Promise<VerifyResult> {
  const now = nowSeconds();
  const rec = await store.getCode(email);
  if (!rec?.hash || !rec.salt || !rec.codeExpiresAt || rec.codeExpiresAt <= now) {
    return { ok: false, reason: "expired" };
  }
  // Count the attempt first (atomically), so parallel guesses cannot exceed the limit.
  if (!(await store.claimAttempt(email, rec.hash, LIMITS.maxAttemptsPerCode))) {
    return { ok: false, reason: "too_many" };
  }

  const given = Buffer.from(hashCode(code, rec.salt));
  const expected = Buffer.from(rec.hash);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
    const attemptsLeft = LIMITS.maxAttemptsPerCode - (rec.attempts + 1);
    return attemptsLeft > 0 ? { ok: false, reason: "wrong", attemptsLeft } : { ok: false, reason: "too_many" };
  }

  // One use only.
  if (!(await store.consumeCode(email, rec.hash))) return { ok: false, reason: "expired" };
  return { ok: true, userId: await store.getOrCreateUser(email, now) };
}
