import { formatRand, type Tone } from "@wacommerce/shared";
import { chatSk, listMessages, msgSk, saveOutgoing, setMode, type ChatItem, type MessageItem } from "./chats";
import { SK, getItem, queryItems, updateItem, type Item } from "./db";
import type { AssistantJob } from "./jobs";
import { llm, type ChatTurn, type ShopContext } from "./llm";
import { MetaError, meta } from "./meta";
import { sellerPrefix, storage } from "./s3";
import { secrets } from "./ssm";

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

interface ProductItem extends Item {
  SK: string;
  name: string;
  description?: string;
  priceCents: number;
  variants?: { name: string; priceCents?: number }[];
  stock?: number | null;
  imageKeys?: string[];
  active?: boolean;
}

export async function shopContext(sellerId: string): Promise<{ shop: ShopContext; products: Map<string, ProductItem> }> {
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

function toTurn(m: MessageItem): ChatTurn {
  const media = m.mediaKind ? `(${m.direction === "in" ? "customer" : "shop"} ${MEDIA_WORDS[m.mediaKind] ?? "sent a file"})` : "";
  const text = [media, m.text].filter(Boolean).join(" ");
  return { from: m.direction === "in" ? "customer" : "shop", text };
}

/** Product card caption, built from the catalogue (never from the AI). */
function caption(p: ProductItem): string {
  const lines = [`*${p.name}*`, formatRand(p.priceCents)];
  if (p.variants?.length) lines.push(`Options: ${p.variants.map((v) => v.name).join(", ")}`);
  if (p.description) lines.push(p.description);
  if (p.stock === 0) lines.push("Sold out at the moment");
  return lines.join("\n").slice(0, 1024);
}

/**
 * Handle a new customer message: fetch its media, then (if the assistant is in charge and this is
 * still the newest message) reply, show products, or hand over to the seller.
 */
export async function runAssistant(job: AssistantJob): Promise<"replied" | "handed_over" | "skipped"> {
  const { sellerId, chatId, messageId } = job;
  const conn = await connection(sellerId);
  if (!conn) return "skipped";

  let msg = await findMessage(sellerId, chatId, messageId);
  if (msg?.mediaId) msg = await fetchMedia(sellerId, msg, conn.token);

  await sleep(debounceMs());
  const chat = await getItem<ChatItem>(sellerId, chatSk(chatId));
  if (!chat || (chat.mode ?? "ai") !== "ai") return "skipped";
  // A newer message arrived: its own job will reply to everything.
  if (chat.lastInboundId !== messageId) return "skipped";

  const { shop, products } = await shopContext(sellerId);
  const history = (await listMessages(sellerId, chatId, HISTORY_TURNS)).map(toTurn);
  let image: { contentType: string; bytes: Uint8Array } | undefined;
  if (msg?.mediaKind === "image" && msg.mediaState === "ready" && msg.mediaKey && msg.mimeType) {
    image = { contentType: msg.mimeType, bytes: await storage.getBytes(msg.mediaKey) };
  }

  const answer = await llm.salesReply({ shop, history, image });

  // The seller may have taken over while the AI was thinking.
  const now = await getItem<ChatItem>(sellerId, chatSk(chatId));
  if (!now || (now.mode ?? "ai") !== "ai" || now.lastInboundId !== messageId) return "skipped";

  const target = { to: chat.waId, recipient: chat.waId ? undefined : chat.userId };
  if (answer.reply) {
    const wamid = await meta.sendText(conn.phoneNumberId, conn.token, target, answer.reply);
    await saveOutgoing(sellerId, chat, wamid, answer.reply, { by: "ai" });
  }
  for (const id of answer.showProductIds) {
    const p = products.get(id);
    if (!p) continue;
    const text = caption(p);
    const imageKey = p.imageKeys?.[0];
    if (imageKey) {
      const link = await storage.presignGet(imageKey);
      const wamid = await meta.sendImage(conn.phoneNumberId, conn.token, target, link, text);
      await saveOutgoing(sellerId, chat, wamid, text, {
        by: "ai",
        type: "image",
        media: { mediaKind: "image", mediaKey: imageKey },
      });
    } else {
      const wamid = await meta.sendText(conn.phoneNumberId, conn.token, target, text);
      await saveOutgoing(sellerId, chat, wamid, text, { by: "ai" });
    }
  }

  if (answer.handover) {
    await setMode(sellerId, chatId, "human", answer.handoverReason);
    log("assistant handed over", { products: answer.showProductIds.length });
    return "handed_over";
  }
  log("assistant replied", { products: answer.showProductIds.length });
  return "replied";
}
