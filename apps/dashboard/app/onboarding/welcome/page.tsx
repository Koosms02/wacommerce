"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useApi } from "@/lib/api";
import { StepHeader } from "@/components/StepHeader";
import { StepNav } from "@/components/StepNav";
import { Button, FieldError, LoadError, LoadingBlock } from "@/components/ui";

export default function WelcomeStep() {
  const router = useRouter();
  const { data, loading, error, reload } = useApi<{ profile: { termsAcceptedAt: string } | null }>("/seller/profile");
  const [checked, setChecked] = useState(false);
  const [showError, setShowError] = useState(false);

  if (loading) return <LoadingBlock />;
  if (error) return <LoadError message={error.message} onRetry={reload} />;
  const alreadyAccepted = Boolean(data?.profile?.termsAcceptedAt);

  function next() {
    if (!alreadyAccepted && !checked) {
      setShowError(true);
      document.getElementById("terms")?.focus();
      return;
    }
    router.push(alreadyAccepted ? "/onboarding/profile" : "/onboarding/profile?terms=accepted");
  }

  return (
    <>
      <StepHeader title="Let’s set up your sales assistant">
        <p>
          Your assistant answers customers on your WhatsApp number, day and night. It knows your products and
          prices, takes orders and sends a payment link. You stay in control and can take over any chat.
        </p>
      </StepHeader>

      <ol className="flex flex-col gap-3">
        {[
          ["Tell us about your business", "Name, area and the languages you sell in."],
          ["Add your products", "Snap photos or a price list. We’ll read them for you."],
          ["Choose how your assistant talks", "Friendly, professional or playful, plus delivery fees."],
          ["Connect Yoco and WhatsApp", "So customers can pay and chat with you."],
        ].map(([title, text], i) => (
          <li key={title} className="flex gap-3 rounded-xl border border-stone-200 bg-white p-4">
            <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-brand-50 text-sm font-bold text-brand-800">
              {i + 1}
            </span>
            <div>
              <p className="font-semibold">{title}</p>
              <p className="text-sm text-stone-600">{text}</p>
            </div>
          </li>
        ))}
      </ol>
      <p className="text-sm text-stone-600">It takes about 15 minutes. You can stop and come back any time.</p>

      <section aria-labelledby="popia" className="rounded-xl border border-amber-200 bg-amber-50 p-4">
        <h2 id="popia" className="font-semibold text-amber-950">
          Your customers’ privacy (POPIA)
        </h2>
        <p className="mt-1 text-sm leading-relaxed text-amber-950">
          Messages your customers send to your assistant are processed by an AI provider outside South Africa so
          the assistant can reply. We only share what is needed to answer and never sell personal information. You
          are responsible for telling your customers that an automated assistant replies on your behalf.
        </p>
      </section>

      {alreadyAccepted ? (
        <p className="text-base text-stone-700">You have already accepted the terms.</p>
      ) : (
        <div className="flex flex-col gap-2">
          <label className="flex min-h-12 cursor-pointer items-start gap-3 rounded-xl border border-stone-300 bg-white p-4 has-[:checked]:border-brand-600 has-[:checked]:bg-brand-50">
            <input
              id="terms"
              type="checkbox"
              checked={checked}
              onChange={(e) => {
                setChecked(e.target.checked);
                setShowError(false);
              }}
              aria-invalid={showError || undefined}
              aria-describedby={showError ? "terms-error" : undefined}
              className="mt-0.5 size-6 shrink-0 accent-brand-700"
            />
            <span className="text-base">
              I accept the terms of service and the privacy notice above.
            </span>
          </label>
          {showError && <FieldError id="terms-error">Please accept the terms to continue</FieldError>}
        </div>
      )}

      <StepNav>
        <Button onClick={next} className="w-full sm:w-auto">
          Get started
        </Button>
      </StepNav>
    </>
  );
}
