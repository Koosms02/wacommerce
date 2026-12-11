import { formatRand, type Tone } from "@wacommerce/shared";
import { chatSk, listMessages, msgSk, saveOutgoing, setMode, type CartLine, type ChatItem, type MessageItem } from "./chats";
import { SK, getItem, queryItems, updateItem } from "./db";
import type { AssistantJob } from "./jobs";
import { llm, type SalesReply, type ChatTurn, type ShopContext } from "./llm";
import { MetaError, meta } from "./meta";
import { sellerPrefix, storage } from "./s3";
import { secrets } from "./ssm";
import {
  addOne,
  cartForAi,
  cartMessage,
  menuMessage,
  optionsMessage,
  orderTexts,
  parseTap,
  priceCart,
  productMessage,
  setQuantity,
  variantIndex,
  type Catalogue,
  type Outgoing,
  type ProductItem,
  type Tap,
} from "./storefront";

/**
 * The AI sales assistant. Runs in the assistant worker (async), never in the webhook.
 * Never logs message text, phone numbers or tokens.
 */

/** WhatsApp's own limits are 16 MB for audio and video; documents can be larger, we stop at 25 MB. */
const MAX_MEDIA_BYTES = 25 * 1024 * 1024;
/** Messages the assistant reads before replying. */
const HISTORY_TURNS = 20;
/** Wait for more messages before replying, so a burst of messages gets one reply. */
const debounceMs = () => Number(process.env.ASSISTANT_DEBOUNCE_MS ?? 3000);

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const log = (msg: string, extra: Record<string, unknown> = {}) => console.info(JSON.stringify({ level: "info", msg, ...extra }));


async function connection(sellerId: string) {
  const w = await getItem<{ status?: string; phoneNumberId?: string; tokenParamName?: string }>(sellerId, SK.whatsapp);
  if (w?.status !== "CONNECTED" || !w.phoneNumberId || !w.tokenParamName) return null;
  return { phoneNumberId: w.phoneNumberId, token: await secrets.get(w.tokenParamName) };
}

/** Find the stored message for a job (its key includes the time, so search the chat). */
async function findMessage(sellerId: string, chatId: string, messageId: string): Promise<MessageItem | null> {
  const messages = await listMessages(sellerId, chatId, 50);
  return messages.find((m) => m.id === messageId) ?? null;
}

/** Copy a customer's photo, video, voice note or document from Meta into our bucket. */
export async function fetchMedia(sellerId: string, msg: MessageItem, token: string): Promise<MessageItem> {
  if (!msg.mediaId || msg.mediaState !== "pending") return msg;
  const sk = msgSk(msg.chatId, msg.at, msg.id);
  try {
    const got = await meta.downloadMedia(msg.mediaId, token, MAX_MEDIA_BYTES);
    if (got === "too_large") {
      await updateItem(sellerId, sk, { mediaState: "too_large" });
      return { ...msg, mediaState: "too_large" };
    }
    const key = `${sellerPrefix(sellerId)}chat-media/${msg.chatId}/${msg.id.replace(/[^A-Za-z0-9_.=-]/g, "_")}`;
    await storage.putBytes(key, got.bytes, got.mimeType);
    await updateItem(sellerId, sk, { mediaState: "ready", mediaKey: key, mimeType: got.mimeType });
    return { ...msg, mediaState: "ready", mediaKey: key, mimeType: got.mimeType };
  } catch (err) {
    console.warn(JSON.stringify({ level: "warn", msg: "media download failed", status: (err as MetaError)?.status }));
    await updateItem(sellerId, sk, { mediaState: "failed" });
    return { ...msg, mediaState: "failed" };
  }
}

export async function shopContext(sellerId: string): Promise<{ shop: ShopContext; products: Catalogue }> {
  const [profile, settings, items] = await Promise.all([
    getItem(sellerId, SK.profile),
    getItem(sellerId, SK.settings),
    queryItems<ProductItem>(sellerId, "PRODUCT#"),
  ]);
  const active = items.filter((p) => p.active !== false).slice(0, 300);
  const products = new Map(active.map((p) => [p.SK.slice("PRODUCT#".length), p]));
  const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : undefined);
  const delivery = (settings?.deliveryOptions as { name: string; feeCents: number; areas?: string[] }[] | undefined) ?? [];

  const shop: ShopContext = {
    businessName: str(profile?.businessName) ?? "our shop",
    category: str(profile?.category),
    area: str(profile?.area),
    description: str(profile?.description),
    languages: profile?.languages as string[] | undefined,
    tone: ((settings?.tone as Tone | undefined) ?? "friendly") as ShopContext["tone"],
    deliveryOptions: delivery.map((d) => ({ name: d.name, fee: formatRand(d.feeCents), areas: d.areas ?? [] })),
    collectionAddress: str(settings?.collectionAddress),
    openingHours: str(settings?.openingHours),
    returnPolicy: str(settings?.returnPolicy),
    handoverRules: str(settings?.handoverRules),
    products: [...products].map(([id, p]) => ({
      id,
      name: p.name,
      price: formatRand(p.priceCents),
      description: str(p.description),
      options: p.variants?.length
        ? p.variants.map((v) => (v.priceCents != null ? `${v.name} (${formatRand(v.priceCents)})` : v.name))
        : undefined,
      inStock: p.stock == null ? undefined : p.stock > 0 ? `${p.stock} in stock` : "sold out",
    })),
  };
  return { shop, products };
}

const MEDIA_WORDS: Record<string, string> = {
  image: "sent a photo",
  video: "sent a video",
  audio: "sent a voice note",
  document: "sent a document",
  sticker: "sent a sticker",
};

/** One message as the AI reads it. Taps are described with the product they were about. */
function toTurn(m: MessageItem, products: Catalogue): ChatTurn {
  const tap = parseTap(m.replyId);
  if (tap) {
    const p = "productId" in tap ? products.get(tap.productId) : undefined;
    return { from: "customer", text: `(tapped "${m.text}"${p ? ` for ${p.name}` : ""})` };
  }
  const media = m.mediaKind ? `(${m.direction === "in" ? "customer" : "shop"} ${MEDIA_WORDS[m.mediaKind] ?? "sent a file"})` : "";
  const text = [media, m.text].filter(Boolean).join(" ");
  return { from: m.direction === "in" ? "customer" : "shop", text };
}

/** Sends messages to one customer and stores each one, labelled as the assistant's. */
function sender(sellerId: string, chat: ChatItem, conn: { phoneNumberId: string; token: string }) {
  const target = { to: chat.waId, recipient: chat.waId ? undefined : chat.userId };
  return {
    async text(text: string) {
      const wamid = await meta.sendText(conn.phoneNumberId, conn.token, target, text);
      await saveOutgoing(sellerId, chat, wamid, text, { by: "ai" });
    },
    async interactive(out: Outgoing) {
      const wamid = await meta.sendInteractive(conn.phoneNumberId, conn.token, target, out.interactive);
      await saveOutgoing(sellerId, chat, wamid, out.text, {
        by: "ai",
        type: "interactive",
        interactive: out.view,
        ...(out.imageKey ? { media: { mediaKind: "image" as const, mediaKey: out.imageKey } } : {}),
      });
    },
  };
}
type Sender = ReturnType<typeof sender>;

interface Ctx {
  sellerId: string;
  chat: ChatItem;
  products: Catalogue;
  send: Sender;
}

async function saveCart(ctx: Ctx, cart: CartLine[]) {
  ctx.chat.cart = cart;
  await updateItem(ctx.sellerId, chatSk(ctx.chat.chatId), { cart });
}

async function sendProduct(ctx: Ctx, productId: string) {
  const p = ctx.products.get(productId);
  if (!p) return;
  const imageKey = p.imageKeys?.[0];
  const link = imageKey ? await storage.presignGet(imageKey) : undefined;
  await ctx.send.interactive(productMessage(productId, p, link));
}

/** Menu, or a handover when the shop has nothing listed yet. Returns false if it handed over. */
async function sendMenu(ctx: Ctx, page: number, body: string): Promise<boolean> {
  const menu = menuMessage(ctx.products, page, body);
  if (menu) {
    await ctx.send.interactive(menu);
    return true;
  }
  await ctx.send.text("We are still adding our products. The owner will reply to you soon.");
  await setMode(ctx.sellerId, ctx.chat.chatId, "human", "Customer wants to see products, but none are listed");
  return false;
}

/** Send the order summary and hand the chat to the seller to confirm delivery and payment. */
async function checkout(ctx: Ctx): Promise<"replied" | "handed_over"> {
  const { lines, totalCents } = priceCart(ctx.chat.cart, ctx.products);
  if (lines.length === 0) {
    await ctx.send.interactive(cartMessage([], ctx.products));
    return "replied";
  }
  const texts = orderTexts(lines, totalCents);
  await ctx.send.text(texts.customer);
  await saveCart(ctx, []);
  await setMode(ctx.sellerId, ctx.chat.chatId, "human", texts.seller);
  log("assistant took an order", { lines: lines.length });
  return "handed_over";
}

/** A button or menu row the customer tapped. Handled without the AI: instant and free. */
async function handleTap(ctx: Ctx, tap: Tap): Promise<"replied" | "handed_over"> {
  switch (tap.kind) {
    case "menu":
      return (await sendMenu(ctx, tap.page, tap.page ? "More from our menu:" : "Here is our menu. Tap View menu to choose.")) ? "replied" : "handed_over";
    case "product":
      if (ctx.products.has(tap.productId)) await sendProduct(ctx, tap.productId);
      else await sendMenu(ctx, 0, "Sorry, that item is no longer available. Here is what we have:");
      return "replied";
    case "add": {
      const p = ctx.products.get(tap.productId);
      if (!p) {
        await sendMenu(ctx, 0, "Sorry, that item is no longer available. Here is what we have:");
        return "replied";
      }
      if (p.variants?.length && (tap.variant == null || !p.variants[tap.variant])) {
        await ctx.send.interactive(optionsMessage(tap.productId, p));
        return "replied";
      }
      const { cart, note } = addOne(ctx.chat.cart, ctx.products, tap.productId, tap.variant);
      await saveCart(ctx, cart);
      await ctx.send.interactive(cartMessage(cart, ctx.products, note));
      return "replied";
    }
    case "cart":
      await ctx.send.interactive(cartMessage(ctx.chat.cart, ctx.products));
      return "replied";
    case "clear":
      await saveCart(ctx, []);
      await ctx.send.interactive(cartMessage([], ctx.products, "Done, your cart is empty."));
      return "replied";
    case "checkout":
      return checkout(ctx);
  }
}

/** Apply the AI's cart changes. Notes say what could not be done (unknown option, stock). */
async function applyCartChanges(ctx: Ctx, answer: SalesReply): Promise<string[]> {
  let cart = ctx.chat.cart ?? [];
  const notes: string[] = [];
  for (const c of answer.cartChanges) {
    const p = ctx.products.get(c.productId);
    if (!p) continue;
    const variant = variantIndex(p, c.option);
    if (variant === "unknown") {
      if (c.quantity > 0) notes.push(`Which option of ${p.name} would you like? ${p.variants!.map((v) => v.name).join(", ")}.`);
      continue;
    }
    const res = setQuantity(cart, ctx.products, c.productId, variant, c.quantity);
    cart = res.cart;
    if (res.note) notes.push(res.note);
  }
  await saveCart(ctx, cart);
  return notes;
}

/**
 * Handle a new customer message: fetch its media, then (if the assistant is in charge and this is
 * still the newest message) answer a tap, or let the AI reply, show products, update the cart,
 * take the order, or hand over to the seller.
 */
export async function runAssistant(job: AssistantJob): Promise<"replied" | "handed_over" | "skipped"> {
  const { sellerId, chatId, messageId } = job;
  const conn = await connection(sellerId);
  if (!conn) return "skipped";

  let msg = await findMessage(sellerId, chatId, messageId);
  if (msg?.mediaId) msg = await fetchMedia(sellerId, msg, conn.token);
  const tap = parseTap(msg?.replyId);

  // Taps get an instant answer; typed messages wait in case more follow.
  if (!tap) await sleep(debounceMs());
  const chat = await getItem<ChatItem>(sellerId, chatSk(chatId));
  if (!chat || (chat.mode ?? "ai") !== "ai") return "skipped";
  // A newer message arrived: its own job will reply to everything.
  if (chat.lastInboundId !== messageId) return "skipped";

  const { shop, products } = await shopContext(sellerId);
  const ctx: Ctx = { sellerId, chat, products, send: sender(sellerId, chat, conn) };
  if (tap) {
    const result = await handleTap(ctx, tap);
    log("assistant answered a tap", { tap: tap.kind });
    return result;
  }

  const history = (await listMessages(sellerId, chatId, HISTORY_TURNS)).map((m) => toTurn(m, products));
  let image: { contentType: string; bytes: Uint8Array } | undefined;
  if (msg?.mediaKind === "image" && msg.mediaState === "ready" && msg.mediaKey && msg.mimeType) {
    image = { contentType: msg.mimeType, bytes: await storage.getBytes(msg.mediaKey) };
  }

  const answer = await llm.salesReply({ shop, history, image, cart: cartForAi(chat.cart, products) });

  // The seller may have taken over while the AI was thinking.
  const now = await getItem<ChatItem>(sellerId, chatSk(chatId));
  if (!now || (now.mode ?? "ai") !== "ai" || now.lastInboundId !== messageId) return "skipped";
  ctx.chat.cart = now.cart;

  const notes = answer.cartChanges.length ? await applyCartChanges(ctx, answer) : [];

  if (answer.checkout) {
    if (answer.reply) await ctx.send.text(answer.reply);
    return checkout(ctx);
  }

  let replied = false;
  if (answer.show === "menu" && !answer.handover) {
    if (!(await sendMenu(ctx, 0, answer.reply || "Here is our menu. Tap View menu to choose."))) return "handed_over";
    replied = true;
  }
  if (answer.reply && !replied) await ctx.send.text(answer.reply);
  for (const id of answer.showProductIds) await sendProduct(ctx, id);
  if (answer.cartChanges.length || answer.show === "cart") {
    await ctx.send.interactive(cartMessage(ctx.chat.cart, products, notes.join("\n") || undefined));
  }

  if (answer.handover) {
    await setMode(sellerId, chatId, "human", answer.handoverReason);
    log("assistant handed over", { products: answer.showProductIds.length });
    return "handed_over";
  }
  log("assistant replied", { products: answer.showProductIds.length, show: answer.show, cartChanges: answer.cartChanges.length });
  return "replied";
}
