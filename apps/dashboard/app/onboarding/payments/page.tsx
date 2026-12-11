"use client";

import { useState } from "react";
import Link from "next/link";
import { PaymentsPanel, type PaymentsView } from "@/components/payments/PaymentsPanel";
import { StepHeader } from "@/components/StepHeader";
import { StepNav } from "@/components/StepNav";
import { buttonClass } from "@/components/ui";

export default function PaymentsStep() {
  const [connected, setConnected] = useState<PaymentsView | null>(null);

  return (
    <>
      <StepHeader title="Get paid with Yoco">
        <p>
          Your assistant sends customers a Yoco payment link. The money goes straight into your Yoco account. We never
          hold it.
        </p>
        <p className="mt-2">
          <strong>This step is optional.</strong> You can skip it now and connect Yoco later from the Payments page.
          Until then, your assistant takes orders and you arrange payment with the customer yourself.
        </p>
      </StepHeader>

      <PaymentsPanel onChange={setConnected} />

      <StepNav back="/onboarding/settings">
        <Link
          href="/onboarding/whatsapp"
          className={buttonClass(connected ? "primary" : "ghost", "w-full sm:w-auto")}
        >
          {connected ? "Continue" : "Skip for now"}
        </Link>
      </StepNav>
    </>
  );
}
