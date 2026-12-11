import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";
import { handler as worker } from "../src/handlers/assistantWorker";
import { handler as chats } from "../src/handlers/chats";
import { chatIdFor, saveIncoming, type WebhookMessage } from "../src/lib/chats";
import { llm, normaliseSalesReply, type SalesReply, type SalesReplyInput } from "../src/lib/llm";
import { meta } from "../src/lib/meta";
import { secrets } from "../src/lib/ssm";
import { installFakeDynamo } from "./helpers/fakeDynamo";
import { installFakeStorage } from "./helpers/fakeStorage";
import { body, makeEvent } from "./helpers/events";

const PHONE_ID = "2222222222";
const CUSTOMER = "27821234567";
const CHAT = chatIdFor({ waId: CUSTOMER });
const NECKLACE = "01JNECKLACE000000000000000";
const EARRINGS = "01JEARRINGS00000000000000";

let db: ReturnType<typeof installFakeDynamo>;
let s3: ReturnType<typeof installFakeStorage>;
let logs: MockInstance[];
let sendText: MockInstance<(typeof meta)["sendText"]>;
let sendInteractive: MockInstance<(typeof meta)["sendInteractive"]>;
let downloadMedia: MockInstance<(typeof meta)["downloadMedia"]>;
let salesReply: MockInstance<(typeof llm)["salesReply"]>;

beforeEach(() => {
  process.env.ASSISTANT_DEBOUNCE_MS = "0";
  db = installFakeDynamo();
  s3 = installFakeStorage();
  vi.spyOn(secrets, "get").mockResolvedValue("token-a");
  let n = 0;
  sendText = vi.spyOn(meta, "sendText").mockImplementation(async () => `wamid.t${++n}`);
  sendInteractive = vi.spyOn(meta, "sendInteractive").mockImplementation(async () => `wamid.i${++n}`);
  downloadMedia = vi.spyOn(meta, "downloadMedia").mockResolvedValue({ bytes: new Uint8Array([1, 2, 3]), mimeType: "image/jpeg" });
  vi.spyOn(meta, "markRead").mockResolvedValue();
  salesReply = vi.spyOn(llm, "salesReply").mockResolvedValue(ai({ reply: "Hi! How can I help?", showProductIds: [], handover: false, handoverReason: "" }));
  logs = (["log", "info", "warn", "error"] as const).map((k) => vi.spyOn(console, k).mockImplementation(() => {}));

  db.put({ PK: "SELLER#A", SK: "WHATSAPP", status: "CONNECTED", phoneNumberId: PHONE_ID, tokenParamName: "/app/sellers/A/meta-token" });
  db.put({ PK: "SELLER#A", SK: "PROFILE", businessName: "Nomsa's Beadwork", area: "Soweto" });
  db.put({ PK: "SELLER#A", SK: "SETTINGS", tone: "friendly", deliveryOptions: [{ name: "PEP Paxi", feeCents: 6000, areas: [] }] });
  db.put({ PK: "SELLER#A", SK: `PRODUCT#${NECKLACE}`, name: "Blue necklace", priceCents: 18000, description: "Glass beads", imageKeys: ["sellers/A/uploads/necklace.jpg"], active: true });
  db.put({ PK: "SELLER#A", SK: `PRODUCT#${EARRINGS}`, name: "Earrings", priceCents: 9000, imageKeys: [], active: true });
  db.put({ PK: "SELLER#A", SK: "PRODUCT#01JHIDDEN0000000000000000", name: "Old stock", priceCents: 100, active: false });
  s3.upload("sellers/A/uploads/necklace.jpg");
});
afterEach(() => {
  db.restore();
  s3.restore();
  vi.restoreAllMocks();
});

/** An AI answer with no actions unless given. */
const ai = (r: Partial<SalesReply>): SalesReply => ({
  reply: "",
  showProductIds: [],
  handover: false,
  handoverReason: "",
  show: "none",
  cartChanges: [],
  checkout: false,
  ...r,
});

let seq = 0;
async function customerSays(text: string, extra: Partial<WebhookMessage> = {}) {
  const m: WebhookMessage = { from: CUSTOMER, id: `wamid.in${++seq}`, timestamp: String(Math.floor(Date.now() / 1000)), type: "text", text: { body: text }, ...extra };
  const saved = await saveIncoming("A", m, "Thandi");
  return { sellerId: "A", chatId: saved!.chatId, messageId: saved!.messageId };
}
const chat = () => db.get("SELLER#A", `CHAT#${CHAT}`)!;
const thread = async () => body(await chats(makeEventFor("GET /chats/{chatId}/messages"))).messages;
function makeEventFor(routeKey: string, b?: unknown) {
  const e = makeEvent(routeKey, { sellerId: "A", body: b });
  e.pathParameters = { chatId: CHAT };
  return e;
}

describe("assistant", () => {
  it("replies to a new chat by itself, from the shop's own facts", async () => {
    await worker(await customerSays("Hi, what do you sell?"));
    expect(sendText).toHaveBeenCalledWith(PHONE_ID, "token-a", { to: CUSTOMER, recipient: undefined }, "Hi! How can I help?");
    const input = salesReply.mock.calls[0][0] as SalesReplyInput;
    expect(input.shop.businessName).toBe("Nomsa's Beadwork");
    expect(input.shop.products.map((p) => p.name)).toEqual(["Blue necklace", "Earrings"]); // hidden product left out
    expect(input.shop.products[0].price).toBe("R180.00");
    expect(input.shop.deliveryOptions[0].fee).toBe("R60.00");
    expect(input.history.at(-1)).toEqual({ from: "customer", text: "Hi, what do you sell?" });
    const msgs = await thread();
    expect(msgs.at(-1)).toMatchObject({ direction: "out", by: "ai", text: "Hi! How can I help?" });
  });

  it("shows products as cards with catalogue prices (never the AI's) and an Add to cart button", async () => {
    salesReply.mockResolvedValue(ai({ reply: "Here you go:", showProductIds: [NECKLACE, EARRINGS] }));
    await worker(await customerSays("Show me necklaces and earrings"));
    expect(sendInteractive).toHaveBeenCalledTimes(2);
    const necklace = sendInteractive.mock.calls[0][3] as any;
    expect(necklace.header.image.link).toContain("sellers/A/uploads/necklace.jpg");
    expect(necklace.body.text).toContain("*Blue necklace*");
    expect(necklace.body.text).toContain("R180.00");
    expect(necklace.body.text).toContain("Glass beads");
    expect(necklace.action.buttons.map((b: any) => b.reply)).toEqual([
      { id: `add:${NECKLACE}`, title: "Add to cart" },
      { id: "cart", title: "View cart" },
      { id: "menu:0", title: "Menu" },
    ]);
    // No photo: no image header.
    const earrings = sendInteractive.mock.calls[1][3] as any;
    expect(earrings.header).toBeUndefined();
    expect(earrings.body.text).toContain("R90.00");
    const msgs = await thread();
    expect(msgs[2]).toMatchObject({
      by: "ai",
      type: "interactive",
      media: { kind: "image", state: "ready" },
      interactive: { buttons: ["Add to cart", "View cart", "Menu"] },
    });
    // Shown in the order they were sent, even within one millisecond.
    expect(msgs.slice(1).map((m: { text: string }) => m.text.split("\n")[0])).toEqual(["Here you go:", "*Blue necklace*", "*Earrings*"]);
  });

  it("hands over: tells the customer, flags the chat and stops replying", async () => {
    salesReply.mockResolvedValue(ai({ reply: "Let me get the owner for you.", showProductIds: [], handover: true, handoverReason: "Order to confirm: 1x Blue necklace" }));
    expect(await runFor("I want to buy the blue necklace")).toBeUndefined();
    expect(chat()).toMatchObject({ mode: "human", needsHuman: true, handoverReason: "Order to confirm: 1x Blue necklace" });
    sendText.mockClear();
    salesReply.mockClear();
    await worker(await customerSays("Hello?"));
    expect(salesReply).not.toHaveBeenCalled();
    expect(sendText).not.toHaveBeenCalled();
  });

  it("stays quiet after the seller takes over, and replies again after handing back", async () => {
    await customerSays("Hi");
    await chats(makeEventFor("PUT /chats/{chatId}/mode", { mode: "human" }));
    await worker(await customerSays("Anyone there?"));
    expect(salesReply).not.toHaveBeenCalled();

    const res = await chats(makeEventFor("PUT /chats/{chatId}/mode", { mode: "ai" }));
    expect(body(res).chat).toMatchObject({ mode: "ai", needsHuman: false });
    await worker(await customerSays("Hello?"));
    expect(salesReply).toHaveBeenCalledTimes(1);
  });

  it("replying by hand takes the chat over", async () => {
    await customerSays("Hi");
    await chats(makeEventFor("POST /chats/{chatId}/messages", { text: "Hi Thandi, Nomsa here" }));
    expect(chat()).toMatchObject({ mode: "human", needsHuman: false });
    const msgs = await thread();
    expect(msgs.at(-1)).toMatchObject({ by: "seller" });
  });

  it("gives one reply to a burst of messages", async () => {
    const first = await customerSays("Hi");
    const second = await customerSays("Do you deliver?");
    await worker(first); // a newer message exists: skip
    await worker(second);
    expect(salesReply).toHaveBeenCalledTimes(1);
  });

  it("does not reply if the seller takes over while the AI is thinking", async () => {
    salesReply.mockImplementation(async () => {
      await chats(makeEventFor("PUT /chats/{chatId}/mode", { mode: "human" }));
      return ai({ reply: "Too late" });
    });
    await worker(await customerSays("Hi"));
    expect(sendText).not.toHaveBeenCalled();
  });

  it("asks the seller to step in when the AI fails", async () => {
    salesReply.mockRejectedValue(new Error("timeout"));
    await worker(await customerSays("Hi"));
    expect(chat()).toMatchObject({ mode: "human", needsHuman: true });
    expect(chat().handoverReason).toMatch(/could not reply/);
  });

  it("never logs message text or numbers", async () => {
    salesReply.mockResolvedValue(ai({ reply: "secret reply", showProductIds: [NECKLACE], handover: true, handoverReason: "secret reason" }));
    await worker(await customerSays("my private question"));
    const all = logs.flatMap((l) => l.mock.calls.map((c) => c.join(" "))).join("\n");
    for (const s of ["my private question", "secret reply", "secret reason", CUSTOMER, "token-a"]) expect(all).not.toContain(s);
  });

  async function runFor(text: string) {
    return worker(await customerSays(text));
  }
});

describe("media", () => {
  it("copies a customer's photo into the bucket, shows it, and lets the AI see it", async () => {
    const job = await customerSays("", { type: "image", text: undefined, image: { id: "media-1", mime_type: "image/jpeg", caption: "Do you have this?" } });
    expect(body(await chats(makeEvent("GET /chats", { sellerId: "A" }))).chats[0].lastPreview).toBe("Photo: Do you have this?");
    await worker(job);
    expect(downloadMedia).toHaveBeenCalledWith("media-1", "token-a", expect.any(Number));
    const msgs = await thread();
    expect(msgs[0]).toMatchObject({ text: "Do you have this?", media: { kind: "image", state: "ready", url: expect.stringContaining(`chat-media/${CHAT}/`) } });
    expect((salesReply.mock.calls[0][0] as SalesReplyInput).image?.contentType).toBe("image/jpeg");
  });

  it("stores voice notes and tells the AI one was sent", async () => {
    downloadMedia.mockResolvedValue({ bytes: new Uint8Array([9]), mimeType: "audio/ogg; codecs=opus" });
    await worker(await customerSays("", { type: "audio", text: undefined, audio: { id: "media-2", mime_type: "audio/ogg; codecs=opus", voice: true } }));
    const msgs = await thread();
    expect(msgs[0].media).toMatchObject({ kind: "audio", state: "ready" });
    expect((salesReply.mock.calls[0][0] as SalesReplyInput).history.at(-1)?.text).toContain("voice note");
  });

  it("marks files that are too big", async () => {
    downloadMedia.mockResolvedValue("too_large");
    await worker(await customerSays("", { type: "video", text: undefined, video: { id: "media-3" } }));
    expect((await thread())[0].media).toMatchObject({ kind: "video", state: "too_large" });
  });

  it("still fetches media when the seller is replying by hand", async () => {
    await customerSays("Hi");
    await chats(makeEventFor("PUT /chats/{chatId}/mode", { mode: "human" }));
    await worker(await customerSays("", { type: "image", text: undefined, image: { id: "media-4" } }));
    expect(downloadMedia).toHaveBeenCalled();
    expect(salesReply).not.toHaveBeenCalled();
  });
});

describe("normaliseSalesReply", () => {
  it("drops product ids that are not in the catalogue and caps at 3", () => {
    const ids = new Set(["a", "b", "c", "d"]);
    const out = normaliseSalesReply({ reply: " Hi ", showProductIds: ["a", "x", "b", "c", "d"], handover: false, handoverReason: "ignored" }, ids);
    expect(out).toEqual(ai({ reply: "Hi", showProductIds: ["a", "b", "c"] }));
  });

  it("always gives a reason when handing over", () => {
    expect(normaliseSalesReply({ reply: "", showProductIds: [], handover: true, handoverReason: "" }, new Set()).handoverReason).toBeTruthy();
  });
});

describe("chat list", () => {
  it("says the assistant sent the last message, without WhatsApp markers", async () => {
    salesReply.mockResolvedValue(ai({ reply: "We have *two* items", showProductIds: [], handover: false, handoverReason: "" }));
    await worker(await customerSays("Hi"));
    expect(body(await chats(makeEvent("GET /chats", { sellerId: "A" }))).chats[0]).toMatchObject({
      lastDirection: "out",
      lastBy: "ai",
      lastPreview: "We have two items",
    });
  });
});
