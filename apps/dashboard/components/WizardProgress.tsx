"use client";

import { usePathname } from "next/navigation";
import { WIZARD_STEPS } from "@/lib/steps";

/** "Step 2 of 7 · Your business" with a segmented bar; done steps green, the current one marigold. */
export function WizardProgress() {
  const pathname = usePathname();
  const index = WIZARD_STEPS.findIndex((s) => pathname.startsWith(`/onboarding/${s.key}`));
  if (index < 0) return null;
  const step = WIZARD_STEPS[index];
  return (
    <div className="flex flex-col gap-2.5">
      <p className="flex items-baseline justify-between gap-3 text-sm">
        <span className="font-semibold text-ink-900">{step.label}</span>
        <span className="tabular-nums text-ink-600">
          Step {index + 1} of {WIZARD_STEPS.length}
        </span>
      </p>
      <div
        role="progressbar"
        aria-label="Setup progress"
        aria-valuemin={1}
        aria-valuemax={WIZARD_STEPS.length}
        aria-valuenow={index + 1}
        aria-valuetext={`Step ${index + 1} of ${WIZARD_STEPS.length}: ${step.label}`}
        className="flex gap-1"
      >
        {WIZARD_STEPS.map((s, i) => (
          <span key={s.key} className="h-1.5 flex-1 overflow-hidden rounded-full bg-ink-200">
            <span
              className={`block h-full origin-left rounded-full transition-transform duration-300 ease-[var(--ease-out-quart)] motion-reduce:transition-none ${
                i < index ? "scale-x-100 bg-brand-600" : i === index ? "scale-x-100 bg-marigold-400" : "scale-x-0"
              }`}
            />
          </span>
        ))}
      </div>
    </div>
  );
}
