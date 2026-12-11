import { runAssistant } from "../lib/assistant";
import { CHAT_ID_RE, setMode } from "../lib/chats";
import type { AssistantJob } from "../lib/jobs";

/**
 * Async worker started by the webhook for each new customer message.
 * Invoked with InvocationType "Event" and no retries (a retry could send a reply twice).
 */
export async function handler(job: AssistantJob): Promise<void> {
  if (!job?.sellerId || !CHAT_ID_RE.test(job.chatId ?? "") || !job.messageId) return;
  try {
    await runAssistant(job);
  } catch (err) {
    console.error(
      JSON.stringify({
        level: "error",
        msg: "assistant failed",
        error: err instanceof Error ? err.name : "Unknown",
        status: (err as { status?: number })?.status,
        code: (err as { code?: number })?.code,
      }),
    );
    // Don't leave the customer waiting silently: ask the seller to step in.
    await setMode(job.sellerId, job.chatId, "human", "The assistant could not reply to the last message").catch(() => {});
  }
}
