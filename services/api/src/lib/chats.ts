import { createHash } from "node:crypto";
import {
  REPLY_WINDOW_MS,
  type ChatView,
  type MessageDirection,
  type MessageStatus,
  type MessageView,
} from "@wacommerce/shared";
import { getItem, isConditionFailed, putItem, queryItems, updateItem, type Item } from "./db";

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
const msgSk = (chatId: string, at: string, wamid: string) => `${msgPrefix(chatId)}${at}#${wamid}`;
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
  lastInboundAt?: string;
  lastInboundId?: string;
  unread: number;
  createdAt: string;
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
}

const PREVIEW_LENGTH = 80;
const preview = (text: string) => (text.length > PREVIEW_LENGTH ? `${text.slice(0, PREVIEW_LENGTH - 1)}…` : text);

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
    unread: c.unread ?? 0,
    canReply: Boolean(until),
    replyUntil: until,
  };
}

export const toMessageView = (m: MessageItem): MessageView => ({
  id: m.id,
  direction: m.direction,
  type: m.type,
  text: m.text,
  at: m.at,
  status: m.status,
  error: m.error,
});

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
  interactive?: { button_reply?: { title?: string }; list_reply?: { title?: string } };
  reaction?: { emoji?: string };
  image?: { caption?: string };
  video?: { caption?: string };
  document?: { caption?: string; filename?: string };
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
      const label = TYPE_LABELS[m.type];
      return caption ? `${label}: ${caption}` : `${label} (open WhatsApp on your phone to see it)`;
    }
    default:
      return TYPE_LABELS[m.type]
        ? `${TYPE_LABELS[m.type]} (open WhatsApp on your phone to see it)`
        : "A message this inbox cannot show yet";
  }
}

const secondsToIso = (ts: string) => {
  const n = Number(ts);
  return new Date(Number.isFinite(n) && n > 0 ? n * 1000 : Date.now()).toISOString();
};

/**
 * Store one incoming message and update its chat. Returns false if it was already stored
 * (Meta retries webhooks and can deliver duplicates).
 */
export async function saveIncoming(sellerId: string, m: WebhookMessage, profileName?: string): Promise<boolean> {
  const ref: CustomerRef = { waId: m.from, userId: m.from_user_id };
  if (!ref.waId && !ref.userId) return false;
  const chatId = chatIdFor(ref);
  const at = secondsToIso(m.timestamp);
  const text = messageText(m);

  const msg: MessageItem = { chatId, id: m.id, direction: "in", type: m.type, text, at, status: "received" };
  try {
    await putItem(sellerId, msgSk(chatId, at, m.id), msg, "create");
  } catch (err) {
    if (isConditionFailed(err)) return false;
    throw err;
  }

  const existing = await getItem<ChatItem>(sellerId, chatSk(chatId));
  const newer = !existing || at >= existing.lastMessageAt;
  const chat: ChatItem = {
    ...(existing ?? { chatId, createdAt: new Date().toISOString(), unread: 0 }),
    chatId,
    waId: ref.waId ?? existing?.waId,
    userId: ref.userId ?? existing?.userId,
    name: profileName || existing?.name,
    unread: (existing?.unread ?? 0) + 1,
    ...(newer ? { lastMessageAt: at, lastPreview: preview(text), lastDirection: "in" as const } : {}),
    ...(!existing?.lastInboundAt || at >= existing.lastInboundAt ? { lastInboundAt: at, lastInboundId: m.id } : {}),
  } as ChatItem;
  await putItem(sellerId, chatSk(chatId), chat, "upsert");
  return true;
}

/** Store a reply we sent and update its chat. */
export async function saveOutgoing(sellerId: string, chat: ChatItem, wamid: string, text: string): Promise<MessageItem> {
  const at = new Date().toISOString();
  const sk = msgSk(chat.chatId, at, wamid);
  const msg: MessageItem = { chatId: chat.chatId, id: wamid, direction: "out", type: "text", text, at, status: "sent" };
  await putItem(sellerId, sk, msg, "create");
  await putItem(sellerId, wamidSk(wamid), { msgSk: sk }, "upsert");
  // Replying means the seller has seen the chat.
  await updateItem(sellerId, chatSk(chat.chatId), { lastMessageAt: at, lastPreview: preview(text), lastDirection: "out", unread: 0 });
  return msg;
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
