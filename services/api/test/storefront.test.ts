import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";
import { handler as worker } from "../src/handlers/assistantWorker";
import { handler as chats } from "../src/handlers/chats";
import { chatIdFor, saveIncoming, type WebhookMessage } from "../src/lib/chats";
import { llm, type SalesReply, type SalesReplyInput } from "../src/lib/llm";
import { meta } from "../src/lib/meta";
import { secrets } from "../src/lib/ssm";
import { menuMessage, parseTap, type ProductItem } from "../src/lib/storefront";
import { installFakeDynamo } from "./helpers/fakeDynamo";
import { installFakeStorage } from "./helpers/fakeStorage";
import { body, makeEvent } from "./helpers/events";

const PHONE_ID = "2222222222";
const CUSTOMER = "27821234567";
const CHAT = chatIdFor({ waId: CUSTOMER });
const BANANA = "01JBANANA00000000000000000";
const BREAD = "01JBREAD000000000000000000";
const CAKE = "01JCAKE0000000000000000000";

let db: ReturnType<typeof installFakeDynamo>;
let s3: ReturnType<typeof installFakeStorage>;
let logs: MockInstance[];
let sendText: MockInstance<(typeof meta)["sendText"]>;
let sendInteractive: MockInstance<(typeof meta)["sendInteractive"]>;
let salesReply: MockInstance<(typeof llm)["salesReply"]>;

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

beforeEach(() => {
  process.env.ASSISTANT_DEBOUNCE_MS = "0";
  db = installFakeDynamo();
  s3 = installFakeStorage();
  vi.spyOn(secrets, "get").mockResolvedValue("token-a");
  let n = 0;
  sendText = vi.spyOn(meta, "sendText").mockImplementation(async () => `wamid.t${++n}`);
  sendInteractive = vi.spyOn(meta, "sendInteractive").mockImplementation(async () => `wamid.i${++n}`);
  vi.spyOn(meta, "markRead").mockResolvedValue();
  salesReply = vi.spyOn(llm, "salesReply").mockResolvedValue(ai({ reply: "Hi!" }));
  logs = (["log", "info", "warn", "error"] as const).map((k) => vi.spyOn(console, k).mockImplementation(() => {}));

  db.put({ PK: "SELLER#A", SK: "WHATSAPP", status: "CONNECTED", phoneNumberId: PHONE_ID, tokenParamName: "/app/sellers/A/meta-token" });
  db.put({ PK: "SELLER#A", SK: "PROFILE", businessName: "Afri Bakery" });
  db.put({ PK: "SELLER#A", SK: `PRODUCT#${BANANA}`, name: "Banana", priceCents: 200, active: true });
  db.put({ PK: "SELLER#A", SK: `PRODUCT#${BREAD}`, name: "Bread", priceCents: 1500, stock: 3, description: "Fresh every morning", active: true });
  db.put({
    PK: "SELLER#A",
    SK: `PRODUCT#${CAKE}`,
    name: "Cake",
    priceCents: 9000,
    variants: [{ name: "Small" }, { name: "Large", priceCents: 15000 }],
    active: true,
  });
  // Another seller's product: its id must not work in seller A's chats.
  db.put({ PK: "SELLER#B", SK: "PRODUCT#01JOTHER000000000000000000", name: "Not yours", priceCents: 1, active: true });
});
afterEach(() => {
  db.restore();
  s3.restore();
  vi.restoreAllMocks();
});

let seq = 0;
async function send(m: Partial<WebhookMessage>) {
  const msg: WebhookMessage = { from: CUSTOMER, id: `wamid.in${++seq}`, timestamp: String(Math.floor(Date.now() / 1000)), type: "text", ...m };
  const saved = await saveIncoming("A", msg, "Thandi");
  return worker({ sellerId: "A", chatId: saved!.chatId, messageId: saved!.messageId });
}
const says = (text: string) => send({ type: "text", text: { body: text } });
const taps = (id: string, title = "tap") => send({ type: "interactive", interactive: { type: "button_reply", button_reply: { id, title } } });
const lastInteractive = () => sendInteractive.mock.calls.at(-1)![3] as any;
const chat = () => db.get("SELLER#A", `CHAT#${CHAT}`)!;
async function thread() {
  const e = makeEvent("GET /chats/{chatId}/messages", { sellerId: "A" });
  e.pathParameters = { chatId: CHAT };
  return body(await chats(e)).messages;
}

describe("menu", () => {
  it("the AI can open the menu; its reply becomes the menu message", async () => {
    salesReply.mockResolvedValue(ai({ reply: "Welcome! Tap View menu to choose.", show: "menu" }));
    await says("Hi");
    expect(sendText).not.toHaveBeenCalled();
    const menu = lastInteractive();
    expect(menu.type).toBe("list");
    expect(menu.body.text).toBe("Welcome! Tap View menu to choose.");
    expect(menu.action.button).toBe("View menu");
    expect(menu.action.sections[0].rows).toEqual([
      { id: `p:${BANANA}`, title: "Banana", description: "R2.00" },
      { id: `p:${BREAD}`, title: "Bread", description: "R15.00 · Fresh every morning" },
      { id: `p:${CAKE}`, title: "Cake", description: "R90.00" },
    ]);
    // The dashboard shows the list too.
    expect((await thread()).at(-1)).toMatchObject({ by: "ai", type: "interactive", interactive: { list: { button: "View menu" } } });
  });

  it("pages long menus 9 at a time with a More items row", () => {
    const catalogue = new Map<string, ProductItem>(
      Array.from({ length: 25 }, (_, i) => [`ID${i}`, { PK: "", SK: `PRODUCT#ID${i}`, name: `Item ${i} with a very long product name`, priceCents: 100 * i }]),
    );
    const first = menuMessage(catalogue, 0, "Menu")!.interactive as any;
    const rows = first.action.sections[0].rows;
    expect(rows).toHaveLength(10);
    expect(rows.at(-1)).toMatchObject({ id: "menu:1", title: "More items" });
    expect(rows[0].title.length).toBeLessThanOrEqual(24);
    const last = menuMessage(catalogue, 2, "More")!.interactive as any;
    expect(last.action.sections[0].rows.map((r: { id: string }) => r.id)).toEqual(["p:ID18", "p:ID19", "p:ID20", "p:ID21", "p:ID22", "p:ID23", "p:ID24"]);
  });

  it("hands over when there is nothing to sell", async () => {
    for (const id of [BANANA, BREAD, CAKE]) db.put({ PK: "SELLER#A", SK: `PRODUCT#${id}`, name: "x", priceCents: 1, active: false });
    await taps("menu:0", "Menu");
    expect(chat()).toMatchObject({ mode: "human", needsHuman: true });
  });
});

describe("taps (no AI involved)", () => {
  it("menu row opens the product card", async () => {
    await taps(`p:${BREAD}`, "Bread");
    expect(salesReply).not.toHaveBeenCalled();
    expect(lastInteractive()).toMatchObject({ type: "button", body: { text: expect.stringContaining("*Bread*\nR15.00") } });
  });

  it("Add to cart adds one each tap and shows the cart with the total", async () => {
    await taps(`add:${BANANA}`, "Add to cart");
    await taps(`add:${BANANA}`, "Add to cart");
    await taps(`add:${BREAD}`, "Add to cart");
    expect(chat().cart).toEqual([
      { productId: BANANA, quantity: 2 },
      { productId: BREAD, quantity: 1 },
    ]);
    const cart = lastInteractive();
    expect(cart.body.text).toBe("*Your cart*\n2 × Banana: R4.00\n1 × Bread: R15.00\n\n*Total: R19.00*");
    expect(cart.action.buttons.map((b: any) => b.reply.id)).toEqual(["checkout", "menu:0", "clear"]);
    expect(salesReply).not.toHaveBeenCalled();
  });

  it("asks for the option first, then uses that option's price", async () => {
    await taps(`add:${CAKE}`, "Add to cart");
    const options = lastInteractive();
    expect(options.type).toBe("list");
    expect(options.action.sections[0].rows).toEqual([
      { id: `add:${CAKE}:0`, title: "Small", description: "R90.00" },
      { id: `add:${CAKE}:1`, title: "Large", description: "R150.00" },
    ]);
    await taps(`add:${CAKE}:1`, "Large");
    expect(lastInteractive().body.text).toContain("1 × Cake (Large): R150.00");
  });

  it("never puts more in the cart than is in stock", async () => {
    for (let i = 0; i < 4; i++) await taps(`add:${BREAD}`, "Add to cart");
    expect(chat().cart).toEqual([{ productId: BREAD, quantity: 3 }]);
    expect(lastInteractive().body.text).toContain("We only have 3 Bread left");
  });

  it("prices the cart from the catalogue now, and drops items no longer for sale", async () => {
    await taps(`add:${BANANA}`);
    await taps(`add:${BREAD}`);
    db.put({ PK: "SELLER#A", SK: `PRODUCT#${BANANA}`, name: "Banana", priceCents: 300, active: true });
    db.put({ PK: "SELLER#A", SK: `PRODUCT#${BREAD}`, name: "Bread", priceCents: 1500, active: false });
    await taps("cart", "View cart");
    expect(lastInteractive().body.text).toBe("*Your cart*\n1 × Banana: R3.00\n\n*Total: R3.00*");
  });

  it("Clear cart empties it", async () => {
    await taps(`add:${BANANA}`);
    await taps("clear", "Clear cart");
    expect(chat().cart).toEqual([]);
    expect(lastInteractive().body.text).toContain("Your cart is empty");
  });

  it("Checkout sends the order, empties the cart and hands the chat to the seller", async () => {
    await taps(`add:${BANANA}`);
    await taps(`add:${BANANA}`);
    await taps(`add:${CAKE}:0`);
    await taps("checkout", "Checkout");
    expect(sendText).toHaveBeenLastCalledWith(
      PHONE_ID,
      "token-a",
      expect.anything(),
      "Thank you! Here is your order:\n2 × Banana: R4.00\n1 × Cake (Small): R90.00\n\n*Total: R94.00*\n\nThe owner will confirm delivery and payment with you shortly.",
    );
    expect(chat()).toMatchObject({
      cart: [],
      mode: "human",
      needsHuman: true,
      handoverReason: "Order to confirm: 2× Banana, 1× Cake (Small). Total R94.00",
    });
  });

  it("Checkout with an empty cart points to the menu", async () => {
    await taps("checkout", "Checkout");
    expect(chat().mode).toBe("ai");
    expect(lastInteractive().body.text).toContain("Your cart is empty");
  });

  it("does nothing when the seller has taken over", async () => {
    await says("Hi");
    db.put({ ...chat(), mode: "human" });
    sendInteractive.mockClear();
    await taps(`add:${BANANA}`);
    expect(sendInteractive).not.toHaveBeenCalled();
    expect(chat().cart).toBeUndefined();
  });

  it("ignores ids that are not ours, and another seller's products", async () => {
    expect(parseTap("add:../../x")).toBeNull();
    expect(parseTap("drop table")).toBeNull();
    await taps("add:01JOTHER000000000000000000");
    expect(chat().cart).toBeUndefined();
    expect(lastInteractive().body.text).toContain("no longer available");
  });
});

describe("AI and the cart", () => {
  it("adds what the customer typed, with the right option, and shows the cart", async () => {
    salesReply.mockResolvedValue(
      ai({
        reply: "Done!",
        cartChanges: [
          { productId: BANANA, option: "", quantity: 5 },
          { productId: CAKE, option: "large", quantity: 1 },
        ],
      }),
    );
    await says("5 bananas and a large cake please");
    expect(chat().cart).toEqual([
      { productId: BANANA, quantity: 5 },
      { productId: CAKE, variant: 1, quantity: 1 },
    ]);
    expect(sendText).toHaveBeenLastCalledWith(PHONE_ID, "token-a", expect.anything(), "Done!");
    expect(lastInteractive().body.text).toContain("*Total: R160.00*");
  });

  it("asks which option when the AI did not say, instead of guessing", async () => {
    salesReply.mockResolvedValue(ai({ reply: "Sure!", cartChanges: [{ productId: CAKE, option: "", quantity: 1 }] }));
    await says("I want a cake");
    expect(chat().cart).toEqual([]);
    expect(lastInteractive().body.text).toContain("Which option of Cake would you like? Small, Large.");
  });

  it("removes items (quantity 0) and can check out", async () => {
    await taps(`add:${BANANA}`);
    await taps(`add:${BREAD}`);
    salesReply.mockResolvedValue(ai({ reply: "Removed the bread. Placing your order.", cartChanges: [{ productId: BREAD, option: "", quantity: 0 }], checkout: true }));
    await says("no bread, that's all");
    expect(chat()).toMatchObject({ cart: [], mode: "human", handoverReason: "Order to confirm: 1× Banana. Total R2.00" });
  });

  it("gives the AI the cart, and describes taps in the history", async () => {
    await taps(`add:${BANANA}`, "Add to cart");
    await says("what's in my cart?");
    const input = salesReply.mock.calls[0][0] as SalesReplyInput;
    expect(input.cart).toEqual([{ productId: BANANA, name: "Banana", quantity: 1 }]);
    expect(input.history.find((t) => t.text.startsWith("(tapped"))).toEqual({ from: "customer", text: '(tapped "Add to cart" for Banana)' });
  });

  it("never logs the order or the customer's words", async () => {
    await taps(`add:${BANANA}`);
    await taps("checkout");
    const all = logs.flatMap((l) => l.mock.calls.map((c) => c.join(" "))).join("\n");
    for (const s of ["Banana", "R2.00", CUSTOMER]) expect(all).not.toContain(s);
  });
});
