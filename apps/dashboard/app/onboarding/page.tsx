"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import type { OnboardingStep } from "@wacommerce/shared";
import { useApi } from "@/lib/api";
import { stepPath } from "@/lib/steps";
import { LoadError, LoadingBlock } from "@/components/ui";

/** /onboarding: resume at the step the API says is next. */
export default function OnboardingResume() {
  const router = useRouter();
  const { data, error, reload } = useApi<{ nextStep: OnboardingStep }>("/onboarding");

  useEffect(() => {
    if (data) router.replace(stepPath(data.nextStep));
  }, [data, router]);

  if (error) return <LoadError message={error.message} onRetry={reload} />;
  return <LoadingBlock label="Opening your setup…" />;
}
