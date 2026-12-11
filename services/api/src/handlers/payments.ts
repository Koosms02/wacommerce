import { YocoKeyInput } from "@wacommerce/shared";
import { getAuth, requireOwner, type AuthedEvent } from "../lib/auth";
import { SK, getItem, nowIso, putItem } from "../lib/db";
import { HttpError, notFound } from "../lib/errors";
import { json, parseBody, withHandler } from "../lib/http";
import { secrets } from "../lib/ssm";
import { keyMode, yoco } from "../lib/yoco";

/** Parameter Store name for a seller's Yoco secret key. */
export const yocoKeyParam = (sellerId: string) => `/app/sellers/${sellerId}/yoco-secret-key`;

export interface PaymentsView {
  provider: "yoco";
  status: "CONNECTED";
  mode: "test" | "live";
  connectedAt: string;
}

/** Only these fields ever leave the API. The key (and its parameter name) never do. */
function toView(item: Record<string, unknown>): PaymentsView {
  return {
    provider: "yoco",
    status: item.status as "CONNECTED",
    mode: item.mode as "test" | "live",
    connectedAt: String(item.connectedAt),
  };
}

export const handler = withHandler<AuthedEvent>(async (event) => {
  const auth = getAuth(event);

  switch (event.routeKey) {
    case "GET /seller/payments": {
      const item = await getItem(auth.sellerId, SK.payments);
      return json(200, { payments: item ? toView(item) : null });
    }

    case "PUT /seller/payments/yoco": {
      requireOwner(auth);
      const { secretKey } = parseBody(event, YocoKeyInput);

      const profile = await getItem(auth.sellerId, SK.profile);
      if (!profile) throw new HttpError(409, "PROFILE_REQUIRED", "Set up your business profile first");

      const check = await yoco.verifySecretKey(secretKey);
      if (check === "invalid") {
        const msg = "Yoco did not accept this key. Copy the secret key again from the Yoco App.";
        throw new HttpError(400, "YOCO_KEY_REJECTED", msg, { secretKey: msg });
      }
      if (check === "unavailable") {
        throw new HttpError(503, "YOCO_UNAVAILABLE", "We could not reach Yoco. Please try again in a minute.");
      }

      // The key goes straight to Parameter Store; DynamoDB keeps only its name.
      const keyParamName = yocoKeyParam(auth.sellerId);
      await secrets.put(keyParamName, secretKey, "Yoco secret key (managed by the seller dashboard)");

      const now = nowIso();
      const item = {
        provider: "yoco",
        keyParamName,
        mode: keyMode(secretKey),
        status: "CONNECTED",
        connectedAt: now,
        updatedAt: now,
      };
      await putItem(auth.sellerId, SK.payments, item, "upsert");
      return json(200, { payments: toView(item) });
    }

    default:
      throw notFound();
  }
});
