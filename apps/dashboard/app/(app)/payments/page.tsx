import { PaymentsPanel } from "@/components/payments/PaymentsPanel";
import { StepHeader } from "@/components/StepHeader";

export default function PaymentsPage() {
  return (
    <>
      <StepHeader title="Payments">
        <p>Customers pay you through your own Yoco account. We never hold your money.</p>
      </StepHeader>
      <PaymentsPanel />
    </>
  );
}
