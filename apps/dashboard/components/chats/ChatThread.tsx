"use client";

import { Fragment, useEffect, useLayoutEffect, useRef, useState } from "react";
import Link from "next/link";
import { ChatMessageInput, MAX_CHAT_TEXT, type ChatView, type MessageView } from "@wacommerce/shared";
import { api, usePolling } from "@/lib/api";
import { Banner, Icon, LoadError, LoadingBlock, Spinner } from "@/components/ui";
import { dayLabel, initials, timeOfDay } from "./format";

type Thread = { chat: ChatView; messages: MessageView[] };
type Pending = { tempId: string; text: string; at: string };

/** One conversation: WhatsApp-style bubbles and a reply box. Refreshes every 4 seconds while open. */
export function ChatThread({ chatId }: { chatId: string }) {
  const { data, loading, error, refresh } = usePolling<Thread>(`/chats/${chatId}/messages`, 4_000);
  const [pending, setPending] = useState<Pending[]>([]);
  const [sent, setSent] = useState<MessageView[]>([]);

  // Messages we just sent stay visible until the next refresh includes them.
  const serverIds = new Set(data?.messages.map((m) => m.id));
  const messages = [...(data?.messages ?? []), ...sent.filter((m) => !serverIds.has(m.id))];
  useBottomScroll(messages.length + pending.length, Boolean(data));

  if (loading) return <LoadingBlock label="Opening chat…" />;
  if (error && !data) {
    return error.code === "NOT_FOUND" ? (
      <Banner tone="info">
        This chat could not be found. <Link href="/chats" className="font-semibold underline">Back to chats</Link>
      </Banner>
    ) : (
      <LoadError message={error.message} onRetry={refresh} />
    );
  }
  if (!data) return null;
  const { chat } = data;
  const title = chat.name || chat.phone || "Customer";

  async function send(text: string): Promise<string | null> {
    const temp: Pending = { tempId: `tmp-${Date.now()}`, text, at: new Date().toISOString() };
    setPending((p) => [...p, temp]);
    const res = await api<{ message: MessageView }>(`/chats/${chatId}/messages`, { method: "POST", body: { text } });
    setPending((p) => p.filter((x) => x.tempId !== temp.tempId));
    if (!res.ok) return res.error.fields?.text ?? res.error.message;
    setSent((s) => [...s, res.data.message]);
    refresh();
    return null;
  }

  return (
    <>
      <header className="-mt-2 flex items-center gap-3">
        <Link
          href="/chats"
          aria-label="Back to chats"
          className="-ml-2 inline-flex size-11 shrink-0 items-center justify-center rounded-full text-ink-700 transition-colors hover:bg-ink-100 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-brand-600/35"
        >
          <Icon name="arrow-left" className="size-5" />
        </Link>
        <span aria-hidden className="flex size-11 shrink-0 items-center justify-center rounded-full bg-brand-100 text-sm font-bold text-brand-900">
          {initials(chat.name, chat.phone)}
        </span>
        <div className="min-w-0">
          <h1 className="truncate font-display text-xl font-bold leading-tight tracking-[-0.01em] text-ink-950">{title}</h1>
          {chat.name && chat.phone && <p className="text-sm text-ink-600 tabular-nums">{chat.phone}</p>}
        </div>
      </header>

      <ol aria-label={`Messages with ${title}`} className="flex flex-1 flex-col gap-1.5">
        {messages.map((m, i) => {
          const showDay = i === 0 || dayLabel(messages[i - 1].at) !== dayLabel(m.at);
          return (
            <Fragment key={m.id}>
              {showDay && (
                <li aria-hidden className="my-3 self-center rounded-full bg-ink-100 px-3 py-1 text-xs font-semibold text-ink-700">
                  {dayLabel(m.at)}
                </li>
              )}
              <Bubble m={m} />
            </Fragment>
          );
        })}
        {pending.map((p) => (
          <Bubble key={p.tempId} m={{ id: p.tempId, direction: "out", type: "text", text: p.text, at: p.at, status: "sent" }} sending />
        ))}
      </ol>

      <Composer chat={chat} onSend={send} />
    </>
  );
}

function Ticks({ status }: { status: MessageView["status"] }) {
  if (status === "failed") return null;
  const double = status === "delivered" || status === "read";
  const label = status === "read" ? "Read" : status === "delivered" ? "Delivered" : "Sent";
  return (
    <svg viewBox="0 0 18 12" className={`h-3 w-[1.125rem] ${status === "read" ? "text-sky-600" : "text-ink-500"}`} aria-label={label} role="img">
      <path d="m1 6.5 3 3L10.5 3" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
      {double && <path d="m7 9.5 1 0L14.5 3" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />}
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
        <p className={`text-[0.9375rem] leading-snug break-words whitespace-pre-wrap ${m.type !== "text" && !out ? "text-ink-700 italic" : ""}`}>
          {m.text}
        </p>
        <p className="mt-0.5 flex items-center justify-end gap-1 text-[0.6875rem] text-ink-600 tabular-nums">
          {timeOfDay(m.at)}
          {out && (sending ? <Spinner className="size-3" /> : <Ticks status={m.status} />)}
        </p>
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

function Composer({ chat, onSend }: { chat: ChatView; onSend: (text: string) => Promise<string | null> }) {
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const box = useRef<HTMLTextAreaElement>(null);
  // Read the clock once on open; the thread refreshes often, so this stays close enough.
  const [openedAt] = useState(() => Date.now());

  if (!chat.canReply) {
    return (
      <div className="sticky bottom-0 z-10 -mx-5 border-t border-ink-200 bg-white px-5 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:static sm:mx-0 sm:rounded-2xl sm:border">
        <p className="flex gap-2 text-[0.9375rem] leading-snug text-ink-700">
          <Icon name="lock" className="mt-0.5 size-[1.125rem] shrink-0 text-ink-500" />
          WhatsApp only lets you reply within 24 hours of the customer’s last message. You can reply again when they
          message you.
        </p>
      </div>
    );
  }

  const closesSoon = chat.replyUntil && Date.parse(chat.replyUntil) - openedAt < 2 * 60 * 60 * 1000;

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
    if (e.key === "Enter" && !e.shiftKey && window.matchMedia("(pointer: fine)").matches) {
      e.preventDefault();
      void submit();
    }
  }

  return (
    <form
      onSubmit={submit}
      className="sticky bottom-0 z-10 -mx-5 flex flex-col gap-2 border-t border-ink-200 bg-white/95 px-5 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-[var(--shadow-lift)] backdrop-blur-sm"
    >
      {error && (
        <p role="alert" className="flex items-center gap-1.5 text-sm font-medium text-red-800">
          <Icon name="alert" className="size-4" />
          {error}
        </p>
      )}
      {closesSoon && chat.replyUntil && (
        <p className="text-xs text-marigold-900">You can reply until {timeOfDay(chat.replyUntil)}.</p>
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
          placeholder="Type a reply"
          className="field-sizing-content max-h-40 min-h-12 flex-1 resize-none rounded-3xl border border-ink-300 bg-white px-4 py-3 text-base text-ink-950 placeholder:text-ink-500 focus:border-brand-600 focus:outline-none focus:ring-[3px] focus:ring-brand-600/20"
        />
        <button
          type="submit"
          disabled={busy}
          aria-label="Send"
          className="inline-flex size-12 shrink-0 items-center justify-center rounded-full bg-brand-700 text-white transition-colors duration-150 hover:bg-brand-800 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-brand-600/35 disabled:opacity-60"
        >
          {busy ? <Spinner className="size-5" /> : <Icon name="arrow-right" className="size-5" />}
        </button>
      </div>
    </form>
  );
}

/** Jump to the newest message on open, and follow new ones while the reader is near the bottom. */
function useBottomScroll(count: number, ready: boolean) {
  const first = useRef(true);
  const nearBottom = useRef(true);

  useEffect(() => {
    const onScroll = () => {
      const gap = document.documentElement.scrollHeight - (window.scrollY + window.innerHeight);
      nearBottom.current = gap < 160;
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useLayoutEffect(() => {
    if (!ready) return;
    if (first.current || nearBottom.current) {
      window.scrollTo({ top: document.documentElement.scrollHeight, behavior: first.current ? "instant" : "smooth" });
      first.current = false;
    }
  }, [count, ready]);
}
