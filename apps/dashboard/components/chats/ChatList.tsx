"use client";

import Link from "next/link";
import { Icon, LoadError, buttonClass } from "@/components/ui";
import { useChats } from "./ChatsContext";
import { initials, listTime } from "./format";

/** Conversations, newest first, for the left pane. */
export function ChatList({
  activeId,
  query = "",
}: {
  activeId?: string;
  query?: string;
}) {
  const { chats, loading, error, refresh } = useChats();

  if (loading) {
    return (
      <ul aria-label="Loading chats" className="flex flex-col">
        {[0, 1, 2, 3].map((i) => (
          <li key={i} className="flex items-center gap-3 px-4 py-3">
            <span className="skeleton size-12 shrink-0 rounded-full" />
            <span className="flex flex-1 flex-col gap-2">
              <span className="skeleton h-4 w-2/5 rounded" />
              <span className="skeleton h-3.5 w-4/5 rounded" />
            </span>
          </li>
        ))}
      </ul>
    );
  }
  if (error && !chats) {
    return (
      <div className="p-4">
        <LoadError message={error.message} onRetry={refresh} />
      </div>
    );
  }

  const all = chats ?? [];
  if (all.length === 0) {
    return (
      <div className="flex flex-col items-start gap-4 px-5 py-8">
        <span
          aria-hidden
          className="flex size-11 items-center justify-center rounded-full bg-brand-50 text-brand-700"
        >
          <Icon name="chats" className="size-6" />
        </span>
        <div>
          <p className="text-base font-semibold text-ink-950">No chats yet</p>
          <p className="mt-1 text-[0.9375rem] leading-snug text-ink-600">
            When a customer messages your WhatsApp number, the chat shows up
            here.
          </p>
        </div>
        <Link href="/whatsapp" className={buttonClass("secondary")}>
          Check your WhatsApp number
        </Link>
      </div>
    );
  }

  const q = query.trim().toLowerCase();
  const digits = q.replace(/\D/g, "");
  const shown = q
    ? all.filter(
        (c) =>
          c.name?.toLowerCase().includes(q) ||
          (digits && c.phone?.replace(/\D/g, "").includes(digits)),
      )
    : all;

  if (shown.length === 0) {
    return (
      <p className="px-5 py-6 text-[0.9375rem] text-ink-600">
        No chats match “{query.trim()}”.
      </p>
    );
  }

  return (
    <ul className="flex flex-col">
      {shown.map((c) => {
        const title = c.name || c.phone || "Customer";
        const active = c.chatId === activeId;
        return (
          <li key={c.chatId}>
            <Link
              href={`/chats/${c.chatId}`}
              aria-current={active ? "page" : undefined}
              className={`flex min-h-[4.5rem] items-center gap-3 px-4 transition-colors duration-150 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-inset focus-visible:ring-brand-600/35 ${
                active ? "bg-ink-100" : "hover:bg-ink-50"
              }`}
            >
              <span
                aria-hidden
                className="flex size-12 shrink-0 items-center justify-center rounded-full bg-brand-100 text-sm font-bold text-brand-900"
              >
                {initials(c.name, c.phone)}
              </span>
              <span className="flex min-h-[4.5rem] min-w-0 flex-1 flex-col justify-center border-b border-ink-100 py-3">
                <span className="flex items-baseline justify-between gap-3">
                  <span
                    className={`truncate text-base ${c.unread ? "font-bold text-ink-950" : "font-semibold text-ink-900"}`}
                  >
                    {title}
                  </span>
                  <span
                    className={`shrink-0 text-xs tabular-nums ${c.unread ? "font-semibold text-brand-700" : "text-ink-600"}`}
                  >
                    {listTime(c.lastMessageAt)}
                  </span>
                </span>
                <span className="mt-0.5 flex items-center justify-between gap-3">
                  <span
                    className={`truncate text-[0.9375rem] ${c.unread ? "text-ink-900" : "text-ink-600"}`}
                  >
                    {c.lastDirection === "out" && (
                      <span className="text-ink-500">
                        {c.lastBy === "ai" ? "Assistant: " : "You: "}
                      </span>
                    )}
                    {c.lastPreview}
                  </span>
                  <span className="flex shrink-0 items-center gap-1.5">
                    {c.needsHuman && (
                      <span className="inline-flex h-5 shrink-0 items-center gap-1 rounded-full bg-marigold-100 px-2 text-xs font-bold text-marigold-900">
                        <Icon name="hand" className="size-3" />
                        Needs you
                      </span>
                    )}
                    {c.unread > 0 && (
                      <span className="flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-brand-600 px-1.5 text-xs font-bold text-white tabular-nums">
                        <span className="sr-only">Unread messages: </span>
                        {c.unread > 99 ? "99+" : c.unread}
                      </span>
                    )}
                  </span>
                </span>
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
