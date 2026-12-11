/**
 * Yoco Checkout API (https://developer.yoco.com/docs/checkout-api).
 * Auth: `Authorization: Bearer <secret key>`. Keys: sk_test_... / sk_live_...
 */
export const YOCO_API_BASE = "https://payments.yoco.com/api";

export type KeyCheck = "valid" | "invalid" | "unavailable";

export const yoco = {
  /**
   * Verify a secret key with a read-only call: GET /api/webhooks lists the
   * account's webhook subscriptions and changes nothing. Yoco's docs list 403
   * for a missing or wrong key; the live API answered 401 when checked on
   * 2026-12-10, so both mean "invalid".
   */
  async verifySecretKey(secretKey: string): Promise<KeyCheck> {
    try {
      const res = await fetch(`${YOCO_API_BASE}/webhooks`, {
        method: "GET",
        headers: { authorization: `Bearer ${secretKey}`, accept: "application/json" },
        signal: AbortSignal.timeout(8000),
      });
      if (res.ok) return "valid";
      if (res.status === 401 || res.status === 403) return "invalid";
      return "unavailable";
    } catch {
      return "unavailable";
    }
  },
};

export const keyMode = (secretKey: string): "test" | "live" => (secretKey.startsWith("sk_live_") ? "live" : "test");
