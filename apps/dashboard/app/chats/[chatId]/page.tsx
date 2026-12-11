import { Suspense } from "react";
import { ChatThread } from "@/components/chats/ChatThread";
import { LoadingBlock } from "@/components/ui";

async function Thread({ params }: { params: Promise<{ chatId: string }> }) {
  const { chatId } = await params;
  return <ChatThread chatId={chatId} />;
}

export default function ChatPage({ params }: PageProps<"/chats/[chatId]">) {
  return (
    <Suspense fallback={<LoadingBlock label="Opening chat…" />}>
      <Thread params={params} />
    </Suspense>
  );
}
