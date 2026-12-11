"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { BrandMark, Icon } from "@/components/ui";
import { ChatList } from "./ChatList";

/**
 * WhatsApp Desktop-style screen: chat list on the left, the open chat on the right.
 * On phones only one shows at a time: the list at /chats, the conversation at /chats/<id>.
 */
export function ChatsFrame({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const activeId = pathname.split("/")[2];
  const open = Boolean(activeId);
  const [query, setQuery] = useState("");

  return (
    <div className="flex h-dvh overflow-hidden bg-white">
      <aside
        className={`${open ? "hidden md:flex" : "flex"} w-full shrink-0 flex-col border-r border-ink-200 bg-white md:w-[22rem] lg:w-[26rem]`}
      >
        <div className="flex h-16 shrink-0 items-center justify-between gap-3 pr-2 pl-4">
          <h1 className="flex items-center gap-2.5">
            <BrandMark className="size-8" />
            <span className="font-display text-xl font-bold tracking-[-0.01em] text-ink-950">
              Chats
            </span>
          </h1>
          <Link
            href="/products"
            className="inline-flex min-h-11 items-center gap-1.5 rounded-full px-3 text-sm font-semibold text-ink-700 transition-colors duration-150 hover:bg-ink-100 hover:text-ink-950 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-brand-600/35"
          >
            <Icon name="store" className="size-[1.125rem]" />
            Dashboard
          </Link>
        </div>

        <div className="shrink-0 px-3 pb-2">
          <label htmlFor="chat-search" className="sr-only">
            Search chats
          </label>
          <input
            id="chat-search"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by name or number"
            className="h-11 w-full rounded-full border border-transparent bg-ink-100 px-4 text-[0.9375rem] text-ink-950 placeholder:text-ink-500 focus:border-brand-600 focus:bg-white focus:outline-none focus:ring-[3px] focus:ring-brand-600/20"
          />
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto">
          <ChatList activeId={activeId} query={query} />
        </div>
      </aside>

      <section
        className={`${open ? "flex" : "hidden md:flex"} min-w-0 flex-1 flex-col`}
      >
        {children}
      </section>
    </div>
  );
}
