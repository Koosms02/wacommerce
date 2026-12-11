"use client";

import { usePathname } from "next/navigation";
import { WIZARD_STEPS } from "@/lib/steps";

export function WizardProgress() {
  const pathname = usePathname();
  const index = WIZARD_STEPS.findIndex((s) => pathname.startsWith(`/onboarding/${s.key}`));
  if (index < 0) return null;
  const step = WIZARD_STEPS[index];
  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm text-stone-600">
        <span className="font-semibold text-stone-900">
          Step {index + 1} of {WIZARD_STEPS.length}
        </span>{" "}
        · {step.label}
      </p>
      <div
        role="progressbar"
        aria-label="Setup progress"
        aria-valuemin={1}
        aria-valuemax={WIZARD_STEPS.length}
        aria-valuenow={index + 1}
        className="flex gap-1"
      >
        {WIZARD_STEPS.map((s, i) => (
          <span
            key={s.key}
            className={`h-1.5 flex-1 rounded-full transition-colors ${i <= index ? "bg-brand-600" : "bg-stone-200"}`}
          />
        ))}
      </div>
    </div>
  );
}
