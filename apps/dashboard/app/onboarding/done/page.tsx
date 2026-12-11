"use client";

import Link from "next/link";
import type { OnboardingStep } from "@wacommerce/shared";
import { useApi } from "@/lib/api";
import { FEATURE_WHATSAPP_CONNECT } from "@/lib/config";
import { stepPath } from "@/lib/steps";
import { StepHeader } from "@/components/StepHeader";
import { StepNav } from "@/components/StepNav";
import { Icon, LoadError, LoadingBlock, buttonClass } from "@/components/ui";

interface OnboardingState {
  status: "NEW" | "ONBOARDING" | "READY";
  steps: Record<OnboardingStep, { complete: boolean }>;
  nextStep: OnboardingStep;
}

/** done: finished; optional: skipped but fine; later: not available yet; todo: still needed. */
type RowState = "done" | "optional" | "later" | "todo";
type Row = { title: string; text: string; state: RowState; href: string };

function summary(s: OnboardingState): Row[] {
  const required = (step: OnboardingStep, title: string, doneText: string, href: string): Row =>
    s.steps[step].complete
      ? { title, text: doneText, state: "done", href }
      : { title, text: "Not done yet.", state: "todo", href: stepPath(step) };

  const payments: Row = s.steps.payments.complete
    ? { title: "Payments", text: "Yoco is connected. Customers can pay by link.", state: "done", href: "/payments" }
    : {
        title: "Payments",
        text: "Not connected. You can add Yoco any time from Payments.",
        state: "optional",
        href: "/payments",
      };

  const whatsapp: Row = s.steps.whatsapp.complete
    ? { title: "WhatsApp", text: "Your number is connected.", state: "done", href: "/whatsapp" }
    : FEATURE_WHATSAPP_CONNECT
      ? { title: "WhatsApp", text: "Not connected yet.", state: "todo", href: stepPath("whatsapp") }
      : { title: "WhatsApp", text: "Opens soon. We will let you know when you can connect.", state: "later", href: "/whatsapp" };

  return [
    required("profile", "Business profile", "Saved.", "/profile"),
    required("products", "Products", "Your assistant knows what you sell.", "/products"),
    required("settings", "Assistant settings", "Tone and delivery are set.", "/settings"),
    payments,
    whatsapp,
  ];
}

const BADGE: Record<RowState, { label: string; className: string }> = {
  done: { label: "Done", className: "bg-brand-700 text-white" },
  optional: { label: "Optional", className: "bg-marigold-100 text-marigold-950" },
  later: { label: "Soon", className: "bg-ink-100 text-ink-800" },
  todo: { label: "To do", className: "bg-red-50 text-red-800 ring-1 ring-red-200" },
};

export default function DoneStep() {
  const { data, loading, error, reload } = useApi<OnboardingState>("/onboarding");
  if (loading) return <LoadingBlock />;
  if (error || !data) return <LoadError message={error?.message ?? "Could not load your setup."} onRetry={reload} />;

  // The API marks the seller READY when nextStep is "done"; trust either signal.
  const ready = data.status === "READY" || data.nextStep === "done";
  const rows = summary(data);
  const whatsappLive = data.steps.whatsapp.complete;

  return (
    <>
      {ready ? (
        <section
          aria-labelledby="done-title"
          className="relative -mx-5 -mt-7 overflow-hidden bg-brand-800 px-5 pt-8 pb-9 text-white sm:mx-0 sm:mt-0 sm:rounded-2xl sm:px-8"
        >
          <span aria-hidden className="absolute -top-16 -right-12 size-48 rounded-full bg-brand-700" />
          <span
            aria-hidden
            className="tick-in absolute top-5 right-5 flex size-11 items-center justify-center rounded-full bg-marigold-400 text-brand-950"
          >
            <Icon name="check" className="size-6" />
          </span>
          <div className="relative flex max-w-md flex-col gap-3 pr-10">
            <h1
              id="done-title"
              className="font-display text-[2.125rem] font-extrabold leading-[1.02] tracking-[-0.025em] sm:text-[2.5rem]"
            >
              Your shop is set up
            </h1>
            <p className="text-base leading-relaxed text-brand-50 text-pretty">
              {whatsappLive
                ? "Your assistant is ready to answer your customers on WhatsApp."
                : "Your assistant starts answering customers as soon as your WhatsApp number is connected. You can change anything below at any time."}
            </p>
          </div>
        </section>
      ) : (
        <StepHeader title="Almost there">
          <p>Finish the steps marked “To do” and your shop is ready.</p>
        </StepHeader>
      )}

      <section aria-labelledby="summary-title" className="flex flex-col gap-3">
        <h2 id="summary-title" className="text-lg font-semibold text-ink-950">
          Your setup
        </h2>
        <ul className="divide-y divide-ink-200 overflow-hidden rounded-2xl border border-ink-200 bg-white">
          {rows.map((row) => (
            <li key={row.title}>
              <Link
                href={row.href}
                className="group flex min-h-16 items-center gap-3 px-4 py-3.5 transition-colors duration-150 hover:bg-ink-50 focus-visible:bg-ink-50 focus-visible:outline-none"
              >
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold text-ink-950">{row.title}</span>
                  <span className="mt-0.5 block text-[0.9375rem] leading-snug text-ink-600">{row.text}</span>
                </span>
                <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${BADGE[row.state].className}`}>
                  {BADGE[row.state].label}
                </span>
                <Icon
                  name="arrow-right"
                  className="size-4 shrink-0 text-ink-400 transition-transform duration-150 group-hover:translate-x-0.5"
                />
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <StepNav back={ready ? null : stepPath("whatsapp")}>
        {ready ? (
          <Link href="/products" className={buttonClass("primary", "w-full sm:w-auto")}>
            Go to my dashboard
            <Icon name="arrow-right" className="size-[1.125rem]" />
          </Link>
        ) : (
          <Link href={stepPath(data.nextStep)} className={buttonClass("primary", "w-full sm:w-auto")}>
            Continue setup
          </Link>
        )}
      </StepNav>
    </>
  );
}
