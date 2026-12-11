import { createHmac, timingSafeEqual } from "node:crypto";
import type { APIGatewayProxyEventV2 } from "aws-lambda";
import { applyStatus, saveIncoming, type WebhookMessage, type WebhookStatus } from "../lib/chats";
import { findSellerIdByPhoneNumberId } from "../lib/db";
import { jobs } from "../lib/jobs";
import { withHandler, type Result } from "../lib/http";
import { secrets } from "../lib/ssm";

/**
 * Meta WhatsApp webhook (public; no JWT). Checked against Meta's docs on 2026-12-11.
 *  GET  /webhooks/whatsapp  verification: echo hub.challenge when hub.verify_token matches
 *  POST /webhooks/whatsapp  notifications, signed with X-Hub-Signature-256 = sha256=HMAC(app secret, raw body)
 * Never logs payloads, phone numbers or message text.
 */

function requireEnv(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`${name} is not set`);
  return v;
}

const text = (status: number, body = ""): Result => ({ statusCode: status, headers: { "content-type": "text/plain" }, body });

function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

async function verify(event: APIGatewayProxyEventV2): Promise<Result> {
  const q = event.queryStringParameters ?? {};
  const expected = await secrets.get(requireEnv("WEBHOOK_VERIFY_TOKEN_PARAM"));
  if (q["hub.mode"] === "subscribe" && q["hub.verify_token"] && safeEqual(q["hub.verify_token"], expected)) {
    return text(200, q["hub.challenge"] ?? "");
  }
  return text(403);
}

interface Change {
  field?: string;
  value?: {
    metadata?: { phone_number_id?: string };
    contacts?: { wa_id?: string; user_id?: string; profile?: { name?: string } }[];
    messages?: WebhookMessage[];
    statuses?: WebhookStatus[];
  };
}

async function receive(event: APIGatewayProxyEventV2): Promise<Result> {
  const raw = event.isBase64Encoded ? Buffer.from(event.body ?? "", "base64") : Buffer.from(event.body ?? "", "utf8");
  const header = event.headers?.["x-hub-signature-256"] ?? "";
  const appSecret = await secrets.get(requireEnv("META_APP_SECRET_PARAM"));
  const expected = `sha256=${createHmac("sha256", appSecret).update(raw).digest("hex")}`;
  if (!header || !safeEqual(header, expected)) {
    console.warn(JSON.stringify({ level: "warn", msg: "webhook signature rejected" }));
    return text(401);
  }

  let payload: { object?: string; entry?: { changes?: Change[] }[] };
  try {
    payload = JSON.parse(raw.toString("utf8"));
  } catch {
    return text(400);
  }
  if (payload.object !== "whatsapp_business_account") return text(200);

  let stored = 0;
  let statuses = 0;
  let unknownNumbers = 0;
  for (const entry of payload.entry ?? []) {
    for (const change of entry.changes ?? []) {
      if (change.field !== "messages" || !change.value) continue;
      const phoneNumberId = change.value.metadata?.phone_number_id;
      const sellerId = phoneNumberId ? await findSellerIdByPhoneNumberId(phoneNumberId) : null;
      if (!sellerId) {
        unknownNumbers++;
        continue;
      }
      for (const m of change.value.messages ?? []) {
        const contact = change.value.contacts?.find(
          (c) => (m.from && c.wa_id === m.from) || (m.from_user_id && c.user_id === m.from_user_id),
        );
        const saved = await saveIncoming(sellerId, m, contact?.profile?.name);
        if (!saved) continue;
        stored++;
        // The worker fetches any media and lets the assistant reply (or stays quiet if the seller took over).
        // A retry would not help (the message is already stored), so log and carry on.
        await jobs.startAssistant({ sellerId, chatId: saved.chatId, messageId: saved.messageId }).catch((err) =>
          console.error(JSON.stringify({ level: "error", msg: "assistant start failed", error: (err as Error)?.name })),
        );
      }
      for (const s of change.value.statuses ?? []) {
        await applyStatus(sellerId, s);
        statuses++;
      }
    }
  }
  console.info(JSON.stringify({ level: "info", msg: "webhook processed", stored, statuses, unknownNumbers }));
  // 200 tells Meta not to retry; duplicates are ignored by saveIncoming.
  return text(200);
}

export const handler = withHandler<APIGatewayProxyEventV2>(async (event) => {
  switch (event.routeKey) {
    case "GET /webhooks/whatsapp":
      return verify(event);
    case "POST /webhooks/whatsapp":
      return receive(event);
    default:
      return text(404);
  }
});
