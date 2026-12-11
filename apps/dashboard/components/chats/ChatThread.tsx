"use client";

import {
  Fragment,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import Link from "next/link";
import {
  ChatMessageInput,
  MAX_CHAT_TEXT,
  type ChatMode,
  type ChatView,
  type MessageInteractive,
  type MessageView,
} from "@wacommerce/shared";
import { api, usePolling } from "@/lib/api";
import {
  Banner,
  Icon,
  LoadError,
  LoadingBlock,
  Spinner,
} from "@/components/ui";
import { useChats } from "./ChatsContext";
import { dayLabel, initials, timeOfDay } from "./format";
import { MessageMedia } from "./MessageMedia";

type Thread = { chat: ChatView; messages: MessageView[] };
type Pending = { tempId: string; text: string; at: string };

/** One conversation pane: header, scrolling bubbles, reply box. Refreshes every 4 seconds while open. */
export function ChatThread({ chatId }: { chatId: string }) {
  const { data, loading, error, refresh } = usePolling<Thread>(
    `/chats/${chatId}/messages`,
    4_000,
  );
  const { refresh: refreshList } = useChats();
  const [pending, setPending] = useState<Pending[]>([]);
  const [sent, setSent] = useState<MessageView[]>([]);
  // The chat as the last mode change returned it, shown until the next refresh replaces `data`.
  const [changed, setChanged] = useState<{
    base: Thread;
    chat: ChatView;
  } | null>(null);

  // Messages we just sent stay visible until the next refresh includes them.
  const serverIds = new Set(data?.messages.map((m) => m.id));
  const messages = [
    ...(data?.messages ?? []),
    ...sent.filter((m) => !serverIds.has(m.id)),
  ];
  const [scrollRef, onScroll] = useBottomScroll(
    messages.length + pending.length,
    Boolean(data),
  );

  // Opening a chat clears its unread count on the server; update the list now.
  const loaded = Boolean(data);
  useEffect(() => {
    if (loaded) refreshList();
  }, [loaded, chatId, refreshList]);

  if (loading) {
    return (
      <div className="flex flex-1 items-center justify-center bg-ink-50">
        <LoadingBlock label="Opening chat…" />
      </div>
    );
  }
  if (error && !data) {
    return (
      <div className="flex flex-1 flex-col gap-4 bg-ink-50 p-6">
        <BackLink />
        {error.code === "NOT_FOUND" ? (
          <Banner tone="info">This chat could not be found.</Banner>
        ) : (
          <LoadError message={error.message} onRetry={refresh} />
        )}
      </div>
    );
  }
  if (!data) return null;
  const chat = changed?.base === data ? changed.chat : data.chat;
  const title = chat.name || chat.phone || "Customer";

  async function send(text: string): Promise<string | null> {
    const temp: Pending = {
      tempId: `tmp-${Date.now()}`,
      text,
      at: new Date().toISOString(),
    };
    setPending((p) => [...p, temp]);
    const res = await api<{ message: MessageView }>(
      `/chats/${chatId}/messages`,
      { method: "POST", body: { text } },
    );
    setPending((p) => p.filter((x) => x.tempId !== temp.tempId));
    if (!res.ok) return res.error.fields?.text ?? res.error.message;
    setSent((s) => [...s, res.data.message]);
    // Replying by hand takes the chat over from the assistant.
    if (data)
      setChanged({
        base: data,
        chat: {
          ...chat,
          mode: "human",
          needsHuman: false,
          handoverReason: undefined,
        },
      });
    refresh();
    refreshList();
    return null;
  }

  async function changeMode(mode: ChatMode): Promise<string | null> {
    const res = await api<{ chat: ChatView }>(`/chats/${chatId}/mode`, {
      method: "PUT",
      body: { mode },
    });
    if (!res.ok) return res.error.message;
    if (data) setChanged({ base: data, chat: res.data.chat });
    refresh();
    refreshList();
    return null;
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <header className="flex h-16 shrink-0 items-center gap-3 border-b border-ink-200 bg-white px-3 md:px-5">
        <BackLink />
        <span
          aria-hidden
          className="flex size-10 shrink-0 items-center justify-center rounded-full bg-brand-100 text-sm font-bold text-brand-900"
        >
          {initials(chat.name, chat.phone)}
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-base font-semibold leading-tight text-ink-950">
            {title}
          </h2>
          <p className="flex items-center gap-1.5 truncate text-sm text-ink-700">
            <span
              aria-hidden
              className={`size-2 shrink-0 rounded-full ${chat.mode === "ai" ? "bg-brand-600" : "bg-marigold-400"}`}
            />
            {chat.mode === "ai" ? "AI is replying" : "You’re replying"}
            {chat.name && chat.phone && (
              <span className="hidden text-ink-600 tabular-nums lg:inline">
                · {chat.phone}
              </span>
            )}
          </p>
        </div>
        <ModeButton key={chat.mode} mode={chat.mode} onChange={changeMode} />
      </header>

      {chat.needsHuman && <HandoverNote reason={chat.handoverReason} />}

      <div
        ref={scrollRef}
        onScroll={onScroll}
        className="min-h-0 flex-1 overflow-y-auto bg-ink-50"
      >
        <ol
          aria-label={`Messages with ${title}`}
          className="mx-auto flex max-w-3xl flex-col gap-1.5 px-3 py-4 md:px-8"
        >
          {messages.map((m, i) => {
            const showDay =
              i === 0 || dayLabel(messages[i - 1].at) !== dayLabel(m.at);
            return (
              <Fragment key={m.id}>
                {showDay && (
                  <li
                    aria-hidden
                    className="sticky top-2 z-[1] my-2 self-center rounded-full bg-white px-3 py-1 text-xs font-semibold text-ink-700 shadow-[var(--shadow-raise)]"
                  >
                    {dayLabel(m.at)}
                  </li>
                )}
                <Bubble m={m} />
              </Fragment>
            );
          })}
          {pending.map((p) => (
            <Bubble
              key={p.tempId}
              m={{
                id: p.tempId,
                direction: "out",
                type: "text",
                text: p.text,
                at: p.at,
                status: "sent",
                by: "seller",
              }}
              sending
            />
          ))}
        </ol>
      </div>

      <Composer key={chatId} chat={chat} onSend={send} />
    </div>
  );
}

/** Phones only: back to the chat list. */
function BackLink() {
  return (
    <Link
      href="/chats"
      aria-label="Back to chats"
      className="-ml-1 inline-flex size-11 shrink-0 items-center justify-center rounded-full text-ink-700 transition-colors hover:bg-ink-100 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-brand-600/35 md:hidden"
    >
      <Icon name="arrow-left" className="size-5" />
    </Link>
  );
}

/** Who answers this customer: the assistant, or the seller by hand. */
function ModeButton({
  mode,
  onChange,
}: {
  mode: ChatMode;
  onChange: (mode: ChatMode) => Promise<string | null>;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ai = mode === "ai";

  async function click() {
    setBusy(true);
    setError(null);
    const failure = await onChange(ai ? "human" : "ai");
    setBusy(false);
    if (failure) setError(failure);
  }

  return (
    <div className="flex shrink-0 flex-col items-end">
      <button
        type="button"
        onClick={click}
        disabled={busy}
        className={`inline-flex h-10 items-center gap-1.5 rounded-full px-3 text-sm sm:px-3.5 font-semibold transition-colors duration-150 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-brand-600/35 disabled:opacity-60 ${
          ai
            ? "bg-ink-950 text-white hover:bg-ink-800"
            : "bg-white text-brand-800 ring-1 ring-brand-300 hover:bg-brand-50"
        }`}
      >
        {busy ? (
          <Spinner className="size-4" />
        ) : (
          <Icon name={ai ? "hand" : "sparkle"} className="size-4" />
        )}
        {ai ? (
          "Take over"
        ) : (
          <>
            <span className="sm:hidden">Use AI</span>
            <span className="hidden sm:inline">Let AI reply</span>
          </>
        )}
      </button>
      {error && (
        <p
          role="alert"
          className="mt-1 max-w-48 text-right text-xs font-medium text-red-800"
        >
          {error}
        </p>
      )}
    </div>
  );
}

/** Shown when the assistant stepped back and the customer is waiting for the seller. */
function HandoverNote({ reason }: { reason?: string }) {
  return (
    <div
      role="status"
      className="shrink-0 border-b border-marigold-200 bg-marigold-50 px-4 py-3 md:px-6"
    >
      <p className="mx-auto flex max-w-3xl gap-2.5 text-[0.9375rem] leading-snug text-marigold-950">
        <Icon
          name="hand"
          className="mt-0.5 size-[1.125rem] shrink-0 text-marigold-700"
        />
        <span>
          <span className="font-semibold">
            The customer is waiting for you.
          </span>{" "}
          {reason ? (
            <span>{reason}</span>
          ) : (
            <span>The assistant could not answer.</span>
          )}
        </span>
      </p>
    </div>
  );
}

/** The buttons or menu the customer saw under an assistant message, shown the way WhatsApp shows them. */
function SentControls({ interactive }: { interactive: MessageInteractive }) {
  const row =
    "flex min-h-10 items-center justify-center gap-1.5 border-t border-brand-200 text-sm font-semibold text-brand-800";
  if (interactive.list) {
    const { button, rows } = interactive.list;
    return (
      <details className="-mx-3.5 mt-1">
        <summary
          className={`${row} cursor-pointer list-none hover:bg-brand-50 [&::-webkit-details-marker]:hidden`}
        >
          <Icon name="list" className="size-4" />
          {button}
          <span className="font-normal text-ink-600">· {rows.length}</span>
        </summary>
        <ul className="border-t border-brand-200 px-3.5 py-1.5">
          {rows.map((r, i) => (
            <li key={i} className="py-1.5">
              <span className="block text-sm font-semibold text-ink-950">
                {r.title}
              </span>
              {r.description && (
                <span className="block text-xs text-ink-600">
                  {r.description}
                </span>
              )}
            </li>
          ))}
        </ul>
      </details>
    );
  }
  return (
    <ul aria-label="Buttons sent" className="-mx-3.5 mt-1">
      {interactive.buttons?.map((b) => (
        <li key={b} className={row}>
          {b}
        </li>
      ))}
    </ul>
  );
}

/** WhatsApp's own formatting: *bold*, _italic_, ~strikethrough~. Everything else stays plain text. */
function formatted(text: string): React.ReactNode[] {
  const parts = text.split(/(\*[^*\n]+\*|_[^_\n]+_|~[^~\n]+~)/g);
  return parts.map((part, i) => {
    if (i % 2 === 0) return part;
    const inner = part.slice(1, -1);
    if (part[0] === "*")
      return (
        <strong key={i} className="font-semibold">
          {inner}
        </strong>
      );
    if (part[0] === "_") return <em key={i}>{inner}</em>;
    return <s key={i}>{inner}</s>;
  });
}

function Ticks({ status }: { status: MessageView["status"] }) {
  if (status === "failed") return null;
  const double = status === "delivered" || status === "read";
  const label =
    status === "read" ? "Read" : status === "delivered" ? "Delivered" : "Sent";
  return (
    <svg
      viewBox="0 0 18 12"
      className={`h-3 w-[1.125rem] ${status === "read" ? "text-sky-600" : "text-ink-500"}`}
      aria-label={label}
      role="img"
    >
      <path
        d="m1 6.5 3 3L10.5 3"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {double && (
        <path
          d="m7 9.5 1 0L14.5 3"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
    </svg>
  );
}

function Bubble({ m, sending = false }: { m: MessageView; sending?: boolean }) {
  const out = m.direction === "out";
  const failed = m.status === "failed";
  return (
    <li className={`flex flex-col ${out ? "items-end" : "items-start"}`}>
      <div
        className={`max-w-[85%] rounded-2xl px-3.5 pt-2 pb-1.5 shadow-[var(--shadow-raise)] sm:max-w-[75%] ${
          out
            ? `rounded-br-md ${failed ? "bg-red-50 ring-1 ring-red-200" : "bg-brand-100"} text-ink-950`
            : "rounded-bl-md bg-white text-ink-950 ring-1 ring-ink-200"
        } ${sending ? "opacity-70" : ""}`}
      >
        {m.by === "ai" && (
          <p className="mb-0.5 flex items-center gap-1 text-xs font-semibold text-brand-800">
            <Icon name="sparkle" className="size-3.5" />
            Assistant
          </p>
        )}
        {!out && m.type === "interactive" && (
          <p className="mb-0.5 flex items-center gap-1 text-xs font-semibold text-ink-600">
            <Icon name="pointer" className="size-3.5" />
            Tapped
          </p>
        )}
        {m.media && <MessageMedia media={m.media} out={out} />}
        {m.text && (
          <p
            className={`text-[0.9375rem] leading-snug break-words whitespace-pre-wrap ${
              m.type !== "text" && m.type !== "interactive" && !m.media && !out
                ? "text-ink-700 italic"
                : ""
            }`}
          >
            {formatted(m.text)}
          </p>
        )}
        <p className="mt-0.5 flex items-center justify-end gap-1 text-[0.6875rem] text-ink-600 tabular-nums">
          {timeOfDay(m.at)}
          {out &&
            (sending ? (
              <Spinner className="size-3" />
            ) : (
              <Ticks status={m.status} />
            ))}
        </p>
        {m.interactive && <SentControls interactive={m.interactive} />}
      </div>
      {failed && (
        <p className="mt-1 flex items-center gap-1 text-xs font-medium text-red-800">
          <Icon name="alert" className="size-3.5" />
          {m.error ?? "Not delivered."}
        </p>
      )}
    </li>
  );
}

function Composer({
  chat,
  onSend,
}: {
  chat: ChatView;
  onSend: (text: string) => Promise<string | null>;
}) {
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const box = useRef<HTMLTextAreaElement>(null);
  // Read the clock once on open; the thread refreshes often, so this stays close enough.
  const [openedAt] = useState(() => Date.now());

  if (!chat.canReply) {
    return (
      <div className="shrink-0 border-t border-ink-200 bg-white px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:px-6">
        <p className="flex gap-2 text-[0.9375rem] leading-snug text-ink-700">
          <Icon
            name="lock"
            className="mt-0.5 size-[1.125rem] shrink-0 text-ink-500"
          />
          WhatsApp only lets you reply within 24 hours of the customer’s last
          message. You can reply again when they message you.
        </p>
      </div>
    );
  }

  const closesSoon =
    chat.replyUntil &&
    Date.parse(chat.replyUntil) - openedAt < 2 * 60 * 60 * 1000;

  async function submit(e?: React.FormEvent) {
    e?.preventDefault();
    const parsed = ChatMessageInput.safeParse({ text });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Type a message");
      box.current?.focus();
      return;
    }
    setBusy(true);
    setError(null);
    const value = parsed.data.text;
    setText("");
    const failure = await onSend(value);
    setBusy(false);
    if (failure) {
      setText(value);
      setError(failure);
    }
    box.current?.focus();
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    // Computers: Enter sends, Shift+Enter adds a line. Phones: Enter adds a line; tap Send.
    if (
      e.key === "Enter" &&
      !e.shiftKey &&
      window.matchMedia("(pointer: fine)").matches
    ) {
      e.preventDefault();
      void submit();
    }
  }

  return (
    <form
      onSubmit={submit}
      className="flex shrink-0 flex-col gap-2 border-t border-ink-200 bg-white px-3 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:px-6"
    >
      {error && (
        <p
          role="alert"
          className="flex items-center gap-1.5 text-sm font-medium text-red-800"
        >
          <Icon name="alert" className="size-4" />
          {error}
        </p>
      )}
      {chat.mode === "ai" && (
        <p className="text-xs text-ink-600">
          The assistant is replying. Sending a message takes over this chat.
        </p>
      )}
      {closesSoon && chat.replyUntil && (
        <p className="text-xs text-marigold-900">
          You can reply until {timeOfDay(chat.replyUntil)}.
        </p>
      )}
      <div className="flex items-end gap-2">
        <label htmlFor="reply" className="sr-only">
          Your reply
        </label>
        <textarea
          id="reply"
          ref={box}
          rows={1}
          maxLength={MAX_CHAT_TEXT}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            if (error) setError(null);
          }}
          onKeyDown={onKeyDown}
          placeholder={
            chat.mode === "ai" ? "Type to take over" : "Type a reply"
          }
          className="field-sizing-content max-h-40 min-h-12 flex-1 resize-none rounded-3xl border border-ink-300 bg-white px-4 py-3 text-base text-ink-950 placeholder:text-ink-500 focus:border-brand-600 focus:outline-none focus:ring-[3px] focus:ring-brand-600/20"
        />
        <button
          type="submit"
          disabled={busy}
          aria-label="Send"
          className="inline-flex size-12 shrink-0 items-center justify-center rounded-full bg-brand-700 text-white transition-colors duration-150 hover:bg-brand-800 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-brand-600/35 disabled:opacity-60"
        >
          {busy ? (
            <Spinner className="size-5" />
          ) : (
            <Icon name="arrow-right" className="size-5" />
          )}
        </button>
      </div>
    </form>
  );
}

/** Jump to the newest message on open, and follow new ones while the reader is near the bottom. */
function useBottomScroll(count: number, ready: boolean) {
  const ref = useRef<HTMLDivElement>(null);
  const first = useRef(true);
  const nearBottom = useRef(true);

  const onScroll = useCallback(() => {
    const el = ref.current;
    if (el)
      nearBottom.current =
        el.scrollHeight - (el.scrollTop + el.clientHeight) < 160;
  }, []);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!ready || !el) return;
    if (first.current || nearBottom.current) {
      el.scrollTo({
        top: el.scrollHeight,
        behavior: first.current ? "instant" : "smooth",
      });
      first.current = false;
    }
  }, [count, ready]);

  return [ref, onScroll] as const;
}
