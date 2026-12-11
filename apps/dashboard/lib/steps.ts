import type { OnboardingStep } from "@wacommerce/shared";

export const WIZARD_STEPS: { key: OnboardingStep; label: string }[] = [
  { key: "welcome", label: "Welcome" },
  { key: "profile", label: "Your business" },
  { key: "products", label: "Products" },
  { key: "settings", label: "Assistant settings" },
  { key: "payments", label: "Payments" },
  { key: "whatsapp", label: "WhatsApp" },
  { key: "done", label: "Done" },
];

export const stepPath = (key: OnboardingStep) => `/onboarding/${key}`;

export function nextStepPath(key: OnboardingStep): string {
  const i = WIZARD_STEPS.findIndex((s) => s.key === key);
  return stepPath(WIZARD_STEPS[Math.min(i + 1, WIZARD_STEPS.length - 1)].key);
}

export function prevStepPath(key: OnboardingStep): string | null {
  const i = WIZARD_STEPS.findIndex((s) => s.key === key);
  return i > 0 ? stepPath(WIZARD_STEPS[i - 1].key) : null;
}
