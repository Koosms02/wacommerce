"use client";

import { createContext, useContext, type ReactNode } from "react";
import type { ChatView } from "@wacommerce/shared";
import { usePolling, type ApiError } from "@/lib/api";

interface ChatsState {
  chats?: ChatView[];
  loading: boolean;
  error?: ApiError;
  refresh: () => void;
}

const ChatsContext = createContext<ChatsState | null>(null);

/** Loads the chat list once for the whole Chats screen and refreshes it every 8 seconds. */
export function ChatsProvider({ children }: { children: ReactNode }) {
  const { data, loading, error, refresh } = usePolling<{ chats: ChatView[] }>(
    "/chats",
    8_000,
  );
  return (
    <ChatsContext.Provider
      value={{ chats: data?.chats, loading, error, refresh }}
    >
      {children}
    </ChatsContext.Provider>
  );
}

export function useChats(): ChatsState {
  const ctx = useContext(ChatsContext);
  if (!ctx) throw new Error("useChats must be used inside ChatsProvider");
  return ctx;
}
