import Link from "next/link";
import type { OnboardingStep } from "@wacommerce/shared";
import { nextStepPath, prevStepPath } from "@/lib/steps";
import { StepHeader } from "./StepHeader";
import { StepNav } from "./StepNav";

/** Placeholder for wizard steps that arrive in later build steps. */
export function ComingSoonStep({ step, title, text }: { step: OnboardingStep; title: string; text: string }) {
  return (
    <>
      <StepHeader title={title}>
        <p>{text}</p>
      </StepHeader>
      <p className="rounded-xl border border-dashed border-stone-300 bg-white p-4 text-sm text-stone-600">
        This step is being built. You can skip it for now.
      </p>
      <StepNav back={prevStepPath(step)}>
        {step !== "done" && (
          <Link
            href={nextStepPath(step)}
            className="inline-flex min-h-12 w-full items-center justify-center rounded-xl bg-brand-700 px-5 text-base font-semibold text-white hover:bg-brand-800 sm:w-auto"
          >
            Continue
          </Link>
        )}
      </StepNav>
    </>
  );
}
