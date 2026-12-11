import { ChatList } from "@/components/chats/ChatList";
import { StepHeader } from "@/components/StepHeader";

export default function ChatsPage() {
  return (
    <>
      <StepHeader title="Chats">
        <p>Messages customers send to your WhatsApp number. Reply here and they get it on WhatsApp.</p>
      </StepHeader>
      <ChatList />
    </>
  );
}
