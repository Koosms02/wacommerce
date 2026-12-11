"use client";

import Link from "next/link";
import type { ChatView } from "@wacommerce/shared";
import { usePolling } from "@/lib/api";
import { Icon, LoadError, LoadingBlock, buttonClass } from "@/components/ui";
import { initials, listTime } from "./format";

/** Conversations, newest first. Refreshes every 10 seconds while open. */
export function ChatList() {
  const { data, loading, error, refresh } = usePolling<{ chats: ChatView[] }>("/chats", 10_000);

  if (loading) return <LoadingBlock label="Loading your chats…" />;
  if (error && !data) return <LoadError message={error.message} onRetry={refresh} />;
  const chats = data?.chats ?? [];

  if (chats.length === 0) {
    return (
      <div className="flex flex-col items-start gap-4 rounded-2xl border border-ink-200 bg-white p-6">
        <span aria-hidden className="flex size-11 items-center justify-center rounded-full bg-brand-50 text-brand-700">
          <Icon name="chats" className="size-6" />
        </span>
        <div>
          <p className="text-base font-semibold text-ink-950">No chats yet</p>
          <p className="mt-1 text-[0.9375rem] leading-snug text-ink-600">
            When a customer messages your WhatsApp number, the chat shows up here.
          </p>
        </div>
        <Link href="/whatsapp" className={buttonClass("secondary")}>
          Check your WhatsApp number
        </Link>
      </div>
    );
  }

  return (
    <ul className="divide-y divide-ink-200 overflow-hidden rounded-2xl border border-ink-200 bg-white">
      {chats.map((c) => {
        const title = c.name || c.phone || "Customer";
        return (
          <li key={c.chatId}>
            <Link
              href={`/chats/${c.chatId}`}
              className="flex min-h-[4.5rem] items-center gap-3 px-4 py-3 transition-colors duration-150 hover:bg-ink-50 focus-visible:bg-ink-50 focus-visible:outline-none"
            >
              <span
                aria-hidden
                className="flex size-11 shrink-0 items-center justify-center rounded-full bg-brand-100 text-sm font-bold text-brand-900"
              >
                {initials(c.name, c.phone)}
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-baseline justify-between gap-3">
                  <span className={`truncate text-base ${c.unread ? "font-bold text-ink-950" : "font-semibold text-ink-900"}`}>
                    {title}
                  </span>
                  <span className={`shrink-0 text-xs tabular-nums ${c.unread ? "font-semibold text-brand-800" : "text-ink-600"}`}>
                    {listTime(c.lastMessageAt)}
                  </span>
                </span>
                <span className="mt-0.5 flex items-center justify-between gap-3">
                  <span className={`truncate text-[0.9375rem] ${c.unread ? "text-ink-900" : "text-ink-600"}`}>
                    {c.lastDirection === "out" && <span className="text-ink-500">You: </span>}
                    {c.lastPreview}
                  </span>
                  {c.unread > 0 && (
                    <span className="flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-brand-700 px-1.5 text-xs font-bold text-white tabular-nums">
                      <span className="sr-only">Unread messages: </span>
                      {c.unread > 99 ? "99+" : c.unread}
                    </span>
                  )}
                </span>
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
