"use client";

import { useState } from "react";
import Link from "next/link";
import { PaymentsPanel, type PaymentsView } from "@/components/payments/PaymentsPanel";
import { StepHeader } from "@/components/StepHeader";
import { StepNav } from "@/components/StepNav";

export default function PaymentsStep() {
  const [connected, setConnected] = useState<PaymentsView | null>(null);

  return (
    <>
      <StepHeader title="Get paid with Yoco">
        <p>
          Your assistant sends customers a Yoco payment link. The money goes straight into your Yoco account. We never
          hold it.
        </p>
      </StepHeader>

      <PaymentsPanel onChange={setConnected} />

      <StepNav back="/onboarding/settings">
        <Link
          href="/onboarding/whatsapp"
          className={`inline-flex min-h-12 w-full items-center justify-center rounded-xl px-5 text-base font-semibold sm:w-auto ${
            connected ? "bg-brand-700 text-white hover:bg-brand-800" : "text-stone-700 hover:bg-stone-100"
          }`}
        >
          {connected ? "Continue" : "Skip for now"}
        </Link>
      </StepNav>
    </>
  );
}
