import { createHash } from "node:crypto";
import {
  REPLY_WINDOW_MS,
  type ChatMode,
  type ChatView,
  type MediaKind,
  type MessageDirection,
  type MessageInteractive,
  type MessageMedia,
  type MessageStatus,
  type MessageView,
} from "@wacommerce/shared";
import { getItem, isConditionFailed, putItem, queryItems, updateItem, type Item } from "./db";
import { storage } from "./s3";

/**
 * WhatsApp inbox storage. Items live under the seller's own PK:
 *  CHAT#<chatId>                    one per customer (name, last message, unread, reply window)
 *  MSG#<chatId>#<iso time>#<wamid>  one per message; the key is fixed per message so webhook
 *                                   retries cannot store a message twice
 *  WAMID#<wamid>                    points an outgoing message id at its MSG item (status ticks)
 * chatId is a hash of the customer's WhatsApp ID, so phone numbers never appear in URLs or logs.
 */

export const chatSk = (chatId: string) => `CHAT#${chatId}`;
const msgPrefix = (chatId: string) => `MSG#${chatId}#`;
export const msgSk = (chatId: string, at: string, wamid: string) => `${msgPrefix(chatId)}${at}#${wamid}`;
const wamidSk = (wamid: string) => `WAMID#${wamid}`;

/** Customer key: phone-based wa_id, or the business-scoped user id for username-only users. */
export interface CustomerRef {
  waId?: string;
  userId?: string;
}

export function chatIdFor(ref: CustomerRef): string {
  const key = ref.waId ? `wa:${ref.waId}` : `user:${ref.userId}`;
  return createHash("sha256").update(key).digest("base64url").slice(0, 22);
}

export const CHAT_ID_RE = /^[A-Za-z0-9_-]{22}$/;

export interface ChatItem extends Item {
  chatId: string;
  waId?: string;
  userId?: string;
  name?: string;
  lastMessageAt: string;
  lastPreview: string;
  lastDirection: MessageDirection;
  /** Who sent the last outgoing message. */
  lastBy?: "ai" | "seller";
  lastInboundAt?: string;
  lastInboundId?: string;
  unread: number;
  createdAt: string;
  /** Missing on older chats: treated as "ai". */
  mode?: ChatMode;
  needsHuman?: boolean;
  handoverReason?: string;
  /** What the customer has added to their cart. Prices are always read from the catalogue. */
  cart?: CartLine[];
}

export interface CartLine {
  productId: string;
  /** Index into the product's variants, when it has options. */
  variant?: number;
  quantity: number;
}

export interface MessageItem extends Item {
  chatId: string;
  id: string;
  direction: MessageDirection;
  type: string;
  text: string;
  at: string;
  status: MessageStatus;
  error?: string;
  by?: "ai" | "seller";
  /** Media: Meta's id (incoming), our S3 copy, and its state. */
  mediaKind?: MediaKind;
  mediaId?: string;
  mediaKey?: string;
  mediaState?: MessageMedia["state"];
  mimeType?: string;
  filename?: string;
  /** Incoming: the id of the button or list row the customer tapped. */
  replyId?: string;
  /** Outgoing: the buttons or list sent with the message. */
  interactive?: MessageInteractive;
}

const PREVIEW_LENGTH = 80;

/** List preview: the text, or a label for media with no caption. */
export function previewOf(type: string, text: string): string {
  const isMedia = MEDIA_KINDS.includes(type as MediaKind);
  if (!text) return TYPE_LABELS[type] ?? "Message";
  return isMedia ? `${TYPE_LABELS[type]}: ${text}` : text;
}
/** One line, without WhatsApp *bold* / _italic_ / ~strike~ markers. */
const preview = (raw: string) => {
  const text = raw.replace(/(^|\s)[*_~]+(\S[^*_~]*?)[*_~]+(?=\s|$)/g, "$1$2").replace(/\s+/g, " ").trim();
  return text.length > PREVIEW_LENGTH ? `${text.slice(0, PREVIEW_LENGTH - 1)}…` : text;
};

export function replyUntil(chat: Pick<ChatItem, "lastInboundAt">): string | undefined {
  if (!chat.lastInboundAt) return undefined;
  const until = Date.parse(chat.lastInboundAt) + REPLY_WINDOW_MS;
  return until > Date.now() ? new Date(until).toISOString() : undefined;
}

export function toChatView(c: ChatItem): ChatView {
  const until = replyUntil(c);
  return {
    chatId: c.chatId,
    name: c.name,
    phone: c.waId ? `+${c.waId}` : undefined,
    lastMessageAt: c.lastMessageAt,
    lastPreview: c.lastPreview,
    lastDirection: c.lastDirection,
    ...(c.lastDirection === "out" && c.lastBy ? { lastBy: c.lastBy } : {}),
    unread: c.unread ?? 0,
    canReply: Boolean(until),
    replyUntil: until,
    mode: c.mode ?? "ai",
    needsHuman: Boolean(c.needsHuman),
    handoverReason: c.handoverReason,
  };
}

export async function toMessageView(m: MessageItem): Promise<MessageView> {
  const media: MessageMedia | undefined = m.mediaKind
    ? {
        kind: m.mediaKind,
        state: m.mediaState ?? "pending",
        url: m.mediaState === "ready" && m.mediaKey ? await storage.presignGetStable(m.mediaKey) : undefined,
        mimeType: m.mimeType,
        filename: m.filename,
      }
    : undefined;
  return {
    id: m.id,
    direction: m.direction,
    type: m.type,
    text: m.text,
    at: m.at,
    status: m.status,
    error: m.error,
    by: m.by,
    media,
    ...(m.interactive ? { interactive: m.interactive } : {}),
  };
}

/* ---------- Incoming webhook payload ---------- */

/** The parts of a WhatsApp webhook message we use. */
export interface WebhookMessage {
  from?: string;
  from_user_id?: string;
  id: string;
  timestamp: string;
  type: string;
  text?: { body?: string };
  button?: { text?: string };
  interactive?: { type?: string; button_reply?: { id?: string; title?: string }; list_reply?: { id?: string; title?: string } };
  reaction?: { emoji?: string };
  image?: WebhookMedia;
  video?: WebhookMedia;
  audio?: WebhookMedia & { voice?: boolean };
  document?: WebhookMedia & { filename?: string };
  sticker?: WebhookMedia;
}

interface WebhookMedia {
  id?: string;
  mime_type?: string;
  caption?: string;
}

const MEDIA_KINDS: MediaKind[] = ["image", "video", "audio", "document", "sticker"];

function mediaOf(m: WebhookMessage) {
  if (!MEDIA_KINDS.includes(m.type as MediaKind)) return null;
  const kind = m.type as MediaKind;
  const media = m[kind];
  if (!media?.id) return null;
  return {
    mediaKind: kind,
    mediaId: media.id,
    mediaState: "pending" as const,
    mimeType: media.mime_type,
    filename: kind === "document" ? (m.document?.filename ?? undefined) : undefined,
  };
}

const TYPE_LABELS: Record<string, string> = {
  image: "Photo",
  video: "Video",
  audio: "Voice note",
  document: "Document",
  sticker: "Sticker",
  location: "Location",
  contacts: "Contact card",
  order: "Order",
};

/** Plain text to show for any incoming message type. Media itself is not downloaded yet. */
export function messageText(m: WebhookMessage): string {
  switch (m.type) {
    case "text":
      return m.text?.body ?? "";
    case "button":
      return m.button?.text ?? "Button reply";
    case "interactive":
      return m.interactive?.button_reply?.title ?? m.interactive?.list_reply?.title ?? "Reply";
    case "reaction":
      return m.reaction?.emoji ? `Reacted ${m.reaction.emoji}` : "Removed a reaction";
    case "image":
    case "video":
    case "document": {
      const caption = m[m.type]?.caption;
      return caption ?? "";
    }
    case "audio":
    case "sticker":
      return "";
    default:
      return TYPE_LABELS[m.type] ?? "A message this inbox cannot show yet";
  }
}

const secondsToIso = (ts: string) => {
  const n = Number(ts);
  return new Date(Number.isFinite(n) && n > 0 ? n * 1000 : Date.now()).toISOString();
};

export interface StoredIncoming {
  chatId: string;
  messageId: string;
  hasMedia: boolean;
}

/**
 * Store one incoming message and update its chat. Returns null if it was already stored
 * (Meta retries webhooks and can deliver duplicates).
 */
export async function saveIncoming(sellerId: string, m: WebhookMessage, profileName?: string): Promise<StoredIncoming | null> {
  const ref: CustomerRef = { waId: m.from, userId: m.from_user_id };
  if (!ref.waId && !ref.userId) return null;
  const chatId = chatIdFor(ref);
  const at = secondsToIso(m.timestamp);
  const text = messageText(m);
  const media = mediaOf(m);

  const replyId = m.interactive?.button_reply?.id ?? m.interactive?.list_reply?.id;
  const msg: MessageItem = {
    chatId,
    id: m.id,
    direction: "in",
    type: m.type,
    text,
    at,
    status: "received",
    ...(media ?? {}),
    ...(replyId ? { replyId: replyId.slice(0, 256) } : {}),
  };
  try {
    await putItem(sellerId, msgSk(chatId, at, m.id), msg, "create");
  } catch (err) {
    if (isConditionFailed(err)) return null;
    throw err;
  }

  const existing = await getItem<ChatItem>(sellerId, chatSk(chatId));
  const newer = !existing || at >= existing.lastMessageAt;
  const chat: ChatItem = {
    ...(existing ?? { chatId, createdAt: new Date().toISOString(), unread: 0, mode: "ai" }),
    chatId,
    waId: ref.waId ?? existing?.waId,
    userId: ref.userId ?? existing?.userId,
    name: profileName || existing?.name,
    unread: (existing?.unread ?? 0) + 1,
    ...(newer ? { lastMessageAt: at, lastPreview: preview(previewOf(m.type, text)), lastDirection: "in" as const } : {}),
    ...(!existing?.lastInboundAt || at >= existing.lastInboundAt ? { lastInboundAt: at, lastInboundId: m.id } : {}),
  } as ChatItem;
  await putItem(sellerId, chatSk(chatId), chat, "upsert");
  return { chatId, messageId: m.id, hasMedia: Boolean(media) };
}

export interface OutgoingExtras {
  by: "ai" | "seller";
  type?: string;
  media?: Pick<MessageItem, "mediaKind" | "mediaKey" | "mimeType">;
  interactive?: MessageInteractive;
  /** The seller replying by hand takes the chat over from the assistant. */
  takeOver?: boolean;
}

// Messages sent one after another (a reply, then product cards) must keep their order,
// even inside the same millisecond: each gets a later time than the one before.
let lastOutgoingMs = 0;
function nextOutgoingAt(): string {
  lastOutgoingMs = Math.max(Date.now(), lastOutgoingMs + 1);
  return new Date(lastOutgoingMs).toISOString();
}

/** Store a message we sent and update its chat. */
export async function saveOutgoing(
  sellerId: string,
  chat: ChatItem,
  wamid: string,
  text: string,
  extras: OutgoingExtras = { by: "seller" },
): Promise<MessageItem> {
  const at = nextOutgoingAt();
  const sk = msgSk(chat.chatId, at, wamid);
  const type = extras.type ?? "text";
  const msg: MessageItem = {
    chatId: chat.chatId,
    id: wamid,
    direction: "out",
    type,
    text,
    at,
    status: "sent",
    by: extras.by,
    ...(extras.media ? { ...extras.media, mediaState: "ready" as const } : {}),
    ...(extras.interactive ? { interactive: extras.interactive } : {}),
  };
  await putItem(sellerId, sk, msg, "create");
  await putItem(sellerId, wamidSk(wamid), { msgSk: sk }, "upsert");
  await updateItem(sellerId, chatSk(chat.chatId), {
    lastMessageAt: at,
    lastPreview: preview(previewOf(type, text)),
    lastDirection: "out",
    lastBy: extras.by,
    // Replying means the seller has seen the chat.
    ...(extras.by === "seller" ? { unread: 0 } : {}),
    ...(extras.takeOver ? { mode: "human", needsHuman: false } : {}),
  });
  return msg;
}

/** Switch who replies. Either way the "needs you" flag is cleared. */
export async function setMode(sellerId: string, chatId: string, mode: ChatMode, handoverReason?: string): Promise<void> {
  await updateItem(sellerId, chatSk(chatId), {
    mode,
    needsHuman: Boolean(handoverReason),
    handoverReason: handoverReason ?? "",
  });
}

/* ---------- Delivery status ---------- */

const STATUS_RANK: Record<string, number> = { sent: 1, delivered: 2, read: 3, failed: 4 };

export interface WebhookStatus {
  id: string;
  status: string;
  errors?: { code?: number; title?: string }[];
}

function failureText(code?: number): string {
  switch (code) {
    case 131047:
      return "Not sent: more than 24 hours since the customer last messaged you.";
    case 131026:
      return "Not delivered: this number may not be on WhatsApp.";
    default:
      return "Not delivered. Try again, or message the customer from your phone.";
  }
}

/** Move an outgoing message's status forward (webhooks can arrive out of order). */
export async function applyStatus(sellerId: string, s: WebhookStatus): Promise<void> {
  const next = STATUS_RANK[s.status];
  if (!next) return;
  const pointer = await getItem<{ msgSk: string }>(sellerId, wamidSk(s.id));
  if (!pointer) return;
  const msg = await getItem<MessageItem>(sellerId, pointer.msgSk);
  if (!msg || (STATUS_RANK[msg.status] ?? 0) >= next) return;
  await updateItem(sellerId, pointer.msgSk, {
    status: s.status as MessageStatus,
    ...(s.status === "failed" ? { error: failureText(s.errors?.[0]?.code) } : {}),
  });
}

/* ---------- Reads for the dashboard ---------- */

export async function listChats(sellerId: string): Promise<ChatItem[]> {
  const chats = await queryItems<ChatItem>(sellerId, "CHAT#");
  return chats.sort((a, b) => b.lastMessageAt.localeCompare(a.lastMessageAt));
}

/** Newest `limit` messages of a chat, oldest first. */
export async function listMessages(sellerId: string, chatId: string, limit = 200): Promise<MessageItem[]> {
  const items = await queryItems<MessageItem>(sellerId, msgPrefix(chatId));
  return items.sort((a, b) => String(a.SK).localeCompare(String(b.SK))).slice(-limit);
}
