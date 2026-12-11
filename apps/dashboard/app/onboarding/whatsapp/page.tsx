"use client";

import { useState } from "react";
import Link from "next/link";
import type { WhatsAppView } from "@wacommerce/shared";
import { FEATURE_WHATSAPP_CONNECT } from "@/lib/config";
import { StepHeader } from "@/components/StepHeader";
import { StepNav } from "@/components/StepNav";
import { WhatsAppPanel } from "@/components/whatsapp/WhatsAppPanel";

export default function WhatsAppStep() {
  const [w, setW] = useState<WhatsAppView | null>(null);
  const canContinue = Boolean(w?.connected) || !FEATURE_WHATSAPP_CONNECT || w?.connectEnabled === false;

  return (
    <>
      <StepHeader title="Connect WhatsApp">
        <p>Link the number your customers already message. Your assistant will reply from it.</p>
      </StepHeader>

      <WhatsAppPanel onChange={setW} />

      <StepNav back="/onboarding/payments">
        <Link
          href="/onboarding/done"
          className={`inline-flex min-h-12 w-full items-center justify-center rounded-xl px-5 text-base font-semibold sm:w-auto ${
            canContinue ? "bg-brand-700 text-white hover:bg-brand-800" : "text-stone-700 hover:bg-stone-100"
          }`}
        >
          {canContinue ? "Continue" : "Skip for now"}
        </Link>
      </StepNav>
    </>
  );
}
