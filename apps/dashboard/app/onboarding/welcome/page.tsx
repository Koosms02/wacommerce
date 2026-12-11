"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useApi } from "@/lib/api";
import { StepNav } from "@/components/StepNav";
import { Banner, Button, FieldError, Icon, LoadError, LoadingBlock } from "@/components/ui";

// Plain words for every seller: short sentences, no jargon.
const STEPS = [
  ["Your business", "Your shop’s name and where you are."],
  ["Your products", "Take photos of what you sell. We do the typing."],
  ["How to talk to customers", "Choose friendly or formal, and add your delivery fees."],
  ["Get paid and go live", "Link your WhatsApp number. Adding Yoco for payments is optional."],
] as const;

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
      <section
        aria-labelledby="welcome-title"
        className="relative -mx-5 -mt-7 overflow-hidden bg-brand-800 px-5 pt-8 pb-9 text-white sm:mx-0 sm:mt-0 sm:rounded-2xl sm:px-8"
      >
        <span aria-hidden className="absolute -top-16 -right-12 size-48 rounded-full bg-brand-700" />
        <span aria-hidden className="absolute top-5 right-5 size-9 rounded-full bg-marigold-400" />
        <div className="relative flex max-w-md flex-col gap-4 pr-6">
          <p className="inline-flex items-center gap-2 self-start rounded-full bg-white/10 px-3 py-1 text-sm font-medium text-brand-50">
            <Icon name="sparkle" className="size-4 text-marigold-300" />
            Takes about 15 minutes
          </p>
          <h1
            id="welcome-title"
            className="font-display text-[2.125rem] font-extrabold leading-[1.02] tracking-[-0.025em] sm:text-[2.5rem]"
          >
            Let’s get your shop answering on WhatsApp
          </h1>
          <p className="text-base leading-relaxed text-brand-50 text-pretty">
            Your assistant replies to customers for you, day and night. It tells them your prices, takes their order
            and sends them a link to pay. You can jump into any chat yourself.
          </p>
        </div>
      </section>

      <section aria-labelledby="steps-title" className="flex flex-col gap-4">
        <h2 id="steps-title" className="text-lg font-semibold text-ink-950">
          4 easy steps
        </h2>
        <ol className="flex flex-col">
          {STEPS.map(([title, text], i) => (
            <li key={title} className="relative flex gap-4 pb-5 last:pb-0">
              {i < STEPS.length - 1 && (
                <span aria-hidden className="absolute top-9 bottom-1 left-[1.0625rem] w-px bg-ink-300" />
              )}
              <span className="relative flex size-9 shrink-0 items-center justify-center rounded-full bg-white text-sm font-bold text-brand-800 ring-1 ring-ink-300">
                {i + 1}
              </span>
              <div className="pt-1.5">
                <p className="font-semibold text-ink-950">{title}</p>
                <p className="mt-0.5 text-[0.9375rem] leading-snug text-ink-600">{text}</p>
              </div>
            </li>
          ))}
        </ol>
        <p className="text-sm text-ink-600">You can stop any time. We save your progress.</p>
      </section>

      <section aria-labelledby="popia" className="flex gap-3 rounded-xl bg-marigold-50 p-4 ring-1 ring-inset ring-marigold-200">
        <Icon name="lock" className="mt-0.5 size-5 shrink-0 text-marigold-700" />
        <div>
          <h2 id="popia" className="font-semibold text-marigold-950">
            Your customers’ privacy
          </h2>
          <p className="mt-1 text-sm leading-relaxed text-marigold-950">
            To reply, your assistant sends customer messages to an AI service outside South Africa. We only share
            what is needed, and we never sell anyone’s information. Please tell your customers that an assistant
            replies for you.
          </p>
          <p className="mt-2 text-xs text-marigold-900">This is required by POPIA, South Africa’s privacy law.
          </p>
        </div>
      </section>

      {alreadyAccepted ? (
        <Banner tone="success">You already agreed to the terms.</Banner>
      ) : (
        <div className="flex flex-col gap-2">
          <label className="flex min-h-12 cursor-pointer items-start gap-3 rounded-xl border border-ink-300 bg-white p-4 transition-colors duration-150 hover:border-ink-400 has-[:checked]:border-brand-600 has-[:checked]:bg-brand-50 has-[:focus-visible]:ring-[3px] has-[:focus-visible]:ring-brand-600/25">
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
            <span className="text-base">I agree to the terms and the privacy note above.</span>
          </label>
          {showError && <FieldError id="terms-error">Tick the box to continue</FieldError>}
        </div>
      )}

      <StepNav>
        <Button onClick={next} className="w-full sm:w-auto">
          Let’s start
        </Button>
      </StepNav>
    </>
  );
}
