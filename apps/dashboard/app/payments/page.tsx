import { PaymentsPanel } from "@/components/payments/PaymentsPanel";
import { SimplePage } from "@/components/SimplePage";

export default function PaymentsPage() {
  return (
    <SimplePage title="Payments">
      <p className="-mt-3 text-base text-stone-700">Customers pay you through your own Yoco account. We never hold your money.</p>
      <PaymentsPanel />
    </SimplePage>
  );
}
