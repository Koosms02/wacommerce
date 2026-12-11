import { StepHeader } from "@/components/StepHeader";
import { WhatsAppPanel } from "@/components/whatsapp/WhatsAppPanel";

export default function WhatsAppPage() {
  return (
    <>
      <StepHeader title="WhatsApp">
        <p>The number your customers message. Your assistant replies from it.</p>
      </StepHeader>
      <WhatsAppPanel />
    </>
  );
}
