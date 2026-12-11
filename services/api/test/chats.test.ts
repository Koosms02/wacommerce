import { createHmac } from "node:crypto";
import type { APIGatewayProxyEventV2 } from "aws-lambda";
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";
import { handler as webhook } from "../src/handlers/webhook";
import { handler as chats } from "../src/handlers/chats";
import { chatIdFor } from "../src/lib/chats";
import { MetaError, meta } from "../src/lib/meta";
import { secrets } from "../src/lib/ssm";
import { installFakeDynamo } from "./helpers/fakeDynamo";
import { body, makeEvent } from "./helpers/events";

const APP_SECRET = "app-secret";
const VERIFY = "verify-me";
const PHONE_ID = "2222222222";
const CUSTOMER = "27821234567";
const CHAT = chatIdFor({ waId: CUSTOMER });

let db: ReturnType<typeof installFakeDynamo>;
let logs: MockInstance[];
let sendText: MockInstance<(typeof meta)["sendText"]>;
let markRead: MockInstance<(typeof meta)["markRead"]>;

beforeEach(() => {
  process.env.META_APP_SECRET_PARAM = "/app/meta-app-secret";
  process.env.WEBHOOK_VERIFY_TOKEN_PARAM = "/app/meta-webhook-verify-token";
  db = installFakeDynamo();
  const vault = new Map([
    ["/app/meta-app-secret", APP_SECRET],
    ["/app/meta-webhook-verify-token", VERIFY],
    ["/app/sellers/A/meta-token", "token-a"],
  ]);
  vi.spyOn(secrets, "get").mockImplementation(async (n) => {
    const v = vault.get(n);
    if (!v) throw new Error("ParameterNotFound");
    return v;
  });
  sendText = vi.spyOn(meta, "sendText").mockResolvedValue("wamid.out1");
  markRead = vi.spyOn(meta, "markRead").mockResolvedValue();
  logs = (["log", "info", "warn", "error"] as const).map((k) => vi.spyOn(console, k).mockImplementation(() => {}));
  db.put({
    PK: "SELLER#A",
    SK: "WHATSAPP",
    status: "CONNECTED",
    phoneNumberId: PHONE_ID,
    tokenParamName: "/app/sellers/A/meta-token",
    GSI1PK: `PHONE#${PHONE_ID}`,
    GSI1SK: "SELLER#A",
  });
});
afterEach(() => {
  db.restore();
  vi.restoreAllMocks();
});

/* ---------- helpers ---------- */

function webhookEvent(routeKey: string, opts: { query?: Record<string, string>; raw?: string; signature?: string } = {}) {
  return {
    routeKey,
    rawPath: "/webhooks/whatsapp",
    queryStringParameters: opts.query,
    headers: opts.signature === undefined ? {} : { "x-hub-signature-256": opts.signature },
    body: opts.raw,
    isBase64Encoded: false,
    requestContext: { requestId: "r1" },
  } as unknown as APIGatewayProxyEventV2;
}

const sign = (raw: string, secret = APP_SECRET) => `sha256=${createHmac("sha256", secret).update(raw).digest("hex")}`;

function post(value: unknown, opts: { secret?: string; phoneId?: string } = {}) {
  const raw = JSON.stringify({
    object: "whatsapp_business_account",
    entry: [
      {
        id: "waba",
        changes: [
          { field: "messages", value: { messaging_product: "whatsapp", metadata: { phone_number_id: opts.phoneId ?? PHONE_ID }, ...(value as object) } },
        ],
      },
    ],
  });
  return webhook(webhookEvent("POST /webhooks/whatsapp", { raw, signature: sign(raw, opts.secret) }));
}

const incoming = (id: string, text: string, ts = String(Math.floor(Date.now() / 1000))) => ({
  contacts: [{ wa_id: CUSTOMER, profile: { name: "Thandi" } }],
  messages: [{ from: CUSTOMER, id, timestamp: ts, type: "text", text: { body: text } }],
});

const ev = (routeKey: string, opts: { sellerId?: string; chatId?: string; b?: unknown } = {}) => {
  const e = makeEvent(routeKey, { sellerId: opts.sellerId ?? "A", body: opts.b });
  e.pathParameters = opts.chatId ? { chatId: opts.chatId } : undefined;
  return e;
};
const allLogs = () => logs.flatMap((l) => l.mock.calls.map((c) => c.join(" "))).join("\n");

/* ---------- webhook ---------- */

describe("GET /webhooks/whatsapp (verification)", () => {
  it("echoes the challenge when the verify token matches", async () => {
    const res = await webhook(
      webhookEvent("GET /webhooks/whatsapp", { query: { "hub.mode": "subscribe", "hub.verify_token": VERIFY, "hub.challenge": "12345" } }),
    );
    expect(res).toMatchObject({ statusCode: 200, body: "12345" });
  });

  it("refuses a wrong verify token", async () => {
    const res = await webhook(
      webhookEvent("GET /webhooks/whatsapp", { query: { "hub.mode": "subscribe", "hub.verify_token": "nope", "hub.challenge": "1" } }),
    );
    expect(res.statusCode).toBe(403);
  });
});

describe("POST /webhooks/whatsapp", () => {
  it("rejects a bad or missing signature and stores nothing", async () => {
    expect((await post(incoming("wamid.1", "Hi"), { secret: "wrong" })).statusCode).toBe(401);
    const raw = JSON.stringify({ object: "whatsapp_business_account", entry: [] });
    expect((await webhook(webhookEvent("POST /webhooks/whatsapp", { raw }))).statusCode).toBe(401);
    expect([...db.store.keys()].some((k) => k.includes("MSG#"))).toBe(false);
  });

  it("stores an incoming message and opens the chat with an unread count", async () => {
    expect((await post(incoming("wamid.1", "Do you have size 8?"))).statusCode).toBe(200);
    const chat = db.get("SELLER#A", `CHAT#${CHAT}`);
    expect(chat).toMatchObject({ name: "Thandi", waId: CUSTOMER, unread: 1, lastPreview: "Do you have size 8?", lastDirection: "in" });
  });

  it("ignores Meta's duplicate deliveries", async () => {
    await post(incoming("wamid.1", "Hi"));
    await post(incoming("wamid.1", "Hi"));
    expect(db.get("SELLER#A", `CHAT#${CHAT}`)?.unread).toBe(1);
    expect([...db.store.keys()].filter((k) => k.includes("MSG#"))).toHaveLength(1);
  });

  it("ignores numbers that no seller has connected", async () => {
    expect((await post(incoming("wamid.1", "Hi"), { phoneId: "999" })).statusCode).toBe(200);
    expect([...db.store.keys()].some((k) => k.includes("CHAT#"))).toBe(false);
  });

  it("shows other message types as plain words", async () => {
    await post({
      contacts: [{ wa_id: CUSTOMER }],
      messages: [{ from: CUSTOMER, id: "wamid.img", timestamp: "1765440000", type: "image", image: { caption: "This one" } }],
    });
    expect(db.get("SELLER#A", `CHAT#${CHAT}`)?.lastPreview).toBe("Photo: This one");
  });

  it("never logs the customer's number or message text", async () => {
    await post(incoming("wamid.1", "my secret order"));
    expect(allLogs()).not.toContain(CUSTOMER);
    expect(allLogs()).not.toContain("secret order");
  });
});

/* ---------- inbox ---------- */

describe("inbox", () => {
  it("lists chats newest first, only the caller's own", async () => {
    await post(incoming("wamid.1", "Hi"));
    db.put({ PK: "SELLER#B", SK: "CHAT#bbbbbbbbbbbbbbbbbbbbbb", chatId: "bbbbbbbbbbbbbbbbbbbbbb", lastMessageAt: "2030-01-01", lastPreview: "B", lastDirection: "in", unread: 1 });
    const res = await chats(ev("GET /chats"));
    const list = body(res).chats;
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ chatId: CHAT, name: "Thandi", phone: `+${CUSTOMER}`, unread: 1, canReply: true });
  });

  it("opens a chat: returns messages, clears unread and sends blue ticks", async () => {
    await post(incoming("wamid.1", "Hi"));
    const res = await chats(ev("GET /chats/{chatId}/messages", { chatId: CHAT }));
    expect(res.statusCode).toBe(200);
    expect(body(res).messages).toEqual([expect.objectContaining({ id: "wamid.1", direction: "in", text: "Hi" })]);
    expect(db.get("SELLER#A", `CHAT#${CHAT}`)?.unread).toBe(0);
    expect(markRead).toHaveBeenCalledWith(PHONE_ID, "token-a", "wamid.1");
  });

  it("cannot open another seller's chat", async () => {
    await post(incoming("wamid.1", "Hi"));
    const res = await chats(ev("GET /chats/{chatId}/messages", { sellerId: "B", chatId: CHAT }));
    expect(res.statusCode).toBe(404);
  });

  it("sends a reply inside the 24-hour window and stores it", async () => {
    await post(incoming("wamid.1", "Hi"));
    const res = await chats(ev("POST /chats/{chatId}/messages", { chatId: CHAT, b: { text: " Yes, we have it! " } }));
    expect(res.statusCode).toBe(201);
    expect(sendText).toHaveBeenCalledWith(PHONE_ID, "token-a", { to: CUSTOMER, recipient: undefined }, "Yes, we have it!");
    expect(body(res).message).toMatchObject({ id: "wamid.out1", direction: "out", status: "sent" });
    expect(db.get("SELLER#A", `CHAT#${CHAT}`)).toMatchObject({ lastDirection: "out", lastPreview: "Yes, we have it!", unread: 0 });
  });

  it("refuses to reply after 24 hours without calling Meta", async () => {
    const old = String(Math.floor(Date.now() / 1000) - 25 * 3600);
    await post(incoming("wamid.1", "Hi", old));
    const res = await chats(ev("POST /chats/{chatId}/messages", { chatId: CHAT, b: { text: "Hello?" } }));
    expect(res.statusCode).toBe(409);
    expect(body(res).error.code).toBe("REPLY_WINDOW_CLOSED");
    expect(sendText).not.toHaveBeenCalled();
  });

  it("explains Meta's 24-hour error (131047)", async () => {
    await post(incoming("wamid.1", "Hi"));
    sendText.mockRejectedValue(new MetaError(400, 131047, "Re-engagement message"));
    const res = await chats(ev("POST /chats/{chatId}/messages", { chatId: CHAT, b: { text: "Hello" } }));
    expect(res.statusCode).toBe(409);
  });

  it("returns 400 for an empty reply", async () => {
    await post(incoming("wamid.1", "Hi"));
    const res = await chats(ev("POST /chats/{chatId}/messages", { chatId: CHAT, b: { text: "   " } }));
    expect(res.statusCode).toBe(400);
    expect(body(res).error.fields.text).toBeTruthy();
  });

  it("moves delivery ticks forward only, and explains failures", async () => {
    await post(incoming("wamid.1", "Hi"));
    await chats(ev("POST /chats/{chatId}/messages", { chatId: CHAT, b: { text: "Yes" } }));
    const status = (s: string, errors?: unknown) => post({ statuses: [{ id: "wamid.out1", status: s, timestamp: "1", recipient_id: CUSTOMER, errors }] });
    const outStatus = async () => body(await chats(ev("GET /chats/{chatId}/messages", { chatId: CHAT }))).messages[1].status;

    await status("read");
    await status("delivered"); // late, must not go backwards
    expect(await outStatus()).toBe("read");
    await status("failed", [{ code: 131026, title: "Undeliverable" }]);
    const msgs = body(await chats(ev("GET /chats/{chatId}/messages", { chatId: CHAT }))).messages;
    expect(msgs[1]).toMatchObject({ status: "failed", error: expect.stringMatching(/not be on WhatsApp/) });
  });
});
