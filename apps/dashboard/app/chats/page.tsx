import { Icon } from "@/components/ui";

/** Right pane on computers when no chat is open (phones show the list instead). */
export default function ChatsHome() {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-4 bg-ink-50 px-8 text-center">
      <span aria-hidden className="flex size-16 items-center justify-center rounded-full bg-brand-100 text-brand-700">
        <Icon name="chats" className="size-8" />
      </span>
      <div className="max-w-sm">
        <h2 className="font-display text-2xl font-bold tracking-[-0.01em] text-ink-950">Pick a chat to reply</h2>
        <p className="mt-2 text-[0.9375rem] leading-relaxed text-ink-600">
          New messages from customers show up on the left within a few seconds. Your replies go to their WhatsApp.
        </p>
      </div>
    </div>
  );
}
