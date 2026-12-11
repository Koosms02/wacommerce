import { ChatMessageInput, ChatModeInput } from "@wacommerce/shared";
import { getAuth, type AuthContext, type AuthedEvent } from "../lib/auth";
import {
  CHAT_ID_RE,
  chatSk,
  listChats,
  listMessages,
  replyUntil,
  saveOutgoing,
  setMode,
  toChatView,
  toMessageView,
  type ChatItem,
} from "../lib/chats";
import { SK, getItem, updateItem } from "../lib/db";
import { HttpError, notFound } from "../lib/errors";
import { json, parseBody, withHandler } from "../lib/http";
import { MetaError, meta } from "../lib/meta";
import { secrets } from "../lib/ssm";

/**
 * Inbox for the seller's WhatsApp number (replying by hand).
 *  GET  /chats                       conversations, newest first
 *  GET  /chats/{chatId}/messages     one conversation; marks it read
 *  POST /chats/{chatId}/messages     send a text reply (only within 24 h of the customer's last message);
 *                                    replying by hand takes the chat over from the assistant
 *  PUT  /chats/{chatId}/mode         {mode: "human"} take over, {mode: "ai"} hand back to the assistant
 * Staff may chat too, so no owner check. Never logs phone numbers or message text.
 */

async function connectedNumber(sellerId: string) {
  const w = await getItem<{ status?: string; phoneNumberId?: string; tokenParamName?: string }>(sellerId, SK.whatsapp);
  if (w?.status !== "CONNECTED" || !w.phoneNumberId || !w.tokenParamName) {
    throw new HttpError(409, "WHATSAPP_NOT_CONNECTED", "Connect your WhatsApp number first.");
  }
  return { phoneNumberId: w.phoneNumberId, token: await secrets.get(w.tokenParamName) };
}

async function loadChat(auth: AuthContext, event: AuthedEvent): Promise<ChatItem> {
  const chatId = event.pathParameters?.chatId ?? "";
  if (!CHAT_ID_RE.test(chatId)) throw notFound("Chat not found");
  const chat = await getItem<ChatItem>(auth.sellerId, chatSk(chatId));
  if (!chat) throw notFound("Chat not found");
  return chat;
}

async function getMessages(auth: AuthContext, event: AuthedEvent) {
  const chat = await loadChat(auth, event);
  const messages = await listMessages(auth.sellerId, chat.chatId);

  if (chat.unread > 0) {
    await updateItem(auth.sellerId, chatSk(chat.chatId), { unread: 0 });
    chat.unread = 0;
    // Blue ticks for the customer; best effort, never blocks the inbox.
    if (chat.lastInboundId) {
      try {
        const { phoneNumberId, token } = await connectedNumber(auth.sellerId);
        await meta.markRead(phoneNumberId, token, chat.lastInboundId);
      } catch (err) {
        console.warn(JSON.stringify({ level: "warn", msg: "mark read failed", error: (err as Error)?.name }));
      }
    }
  }
  return json(200, { chat: toChatView(chat), messages: await Promise.all(messages.map(toMessageView)) });
}

async function send(auth: AuthContext, event: AuthedEvent) {
  const chat = await loadChat(auth, event);
  const { text } = parseBody(event, ChatMessageInput);
  if (!replyUntil(chat)) {
    throw new HttpError(
      409,
      "REPLY_WINDOW_CLOSED",
      "WhatsApp only lets you reply within 24 hours of the customer's last message. Wait for them to message you again.",
    );
  }
  const { phoneNumberId, token } = await connectedNumber(auth.sellerId);

  let wamid: string;
  try {
    wamid = await meta.sendText(phoneNumberId, token, { to: chat.waId, recipient: chat.waId ? undefined : chat.userId }, text);
  } catch (err) {
    if (err instanceof MetaError) {
      console.error(JSON.stringify({ level: "error", msg: "send failed", status: err.status, code: err.code }));
      if (err.code === 131047) {
        throw new HttpError(409, "REPLY_WINDOW_CLOSED", "More than 24 hours have passed since the customer last messaged you.");
      }
      throw new HttpError(503, "WHATSAPP_UNAVAILABLE", "Your message was not sent. Please try again.");
    }
    throw err;
  }

  const msg = await saveOutgoing(auth.sellerId, chat, wamid, text, { by: "seller", takeOver: true });
  return json(201, { message: await toMessageView(msg) });
}

async function changeMode(auth: AuthContext, event: AuthedEvent) {
  const chat = await loadChat(auth, event);
  const { mode } = parseBody(event, ChatModeInput);
  await setMode(auth.sellerId, chat.chatId, mode);
  return json(200, { chat: toChatView({ ...chat, mode, needsHuman: false, handoverReason: "" }) });
}

export const handler = withHandler<AuthedEvent>(async (event) => {
  const auth = getAuth(event);
  switch (event.routeKey) {
    case "GET /chats":
      return json(200, { chats: (await listChats(auth.sellerId)).map(toChatView) });
    case "GET /chats/{chatId}/messages":
      return getMessages(auth, event);
    case "POST /chats/{chatId}/messages":
      return send(auth, event);
    case "PUT /chats/{chatId}/mode":
      return changeMode(auth, event);
    default:
      throw notFound();
  }
});
