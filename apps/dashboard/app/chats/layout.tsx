import { Suspense } from "react";
import { ChatsFrame } from "@/components/chats/ChatsFrame";
import { ChatsProvider } from "@/components/chats/ChatsContext";
import { LoadingBlock } from "@/components/ui";

/** Full-screen inbox, outside the dashboard frame (like WhatsApp Desktop). */
export default function ChatsLayout({ children }: { children: React.ReactNode }) {
  return (
    <ChatsProvider>
      <Suspense
        fallback={
          <div className="p-6">
            <LoadingBlock label="Opening chats…" />
          </div>
        }
      >
        <ChatsFrame>{children}</ChatsFrame>
      </Suspense>
    </ChatsProvider>
  );
}
