"use client";

import { useState } from "react";
import Link from "next/link";
import type { WhatsAppView } from "@wacommerce/shared";
import { FEATURE_WHATSAPP_CONNECT } from "@/lib/config";
import { StepHeader } from "@/components/StepHeader";
import { StepNav } from "@/components/StepNav";
import { buttonClass } from "@/components/ui";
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
          className={buttonClass(canContinue ? "primary" : "ghost", "w-full sm:w-auto")}
        >
          {canContinue ? "Continue" : "Skip for now"}
        </Link>
      </StepNav>
    </>
  );
}
