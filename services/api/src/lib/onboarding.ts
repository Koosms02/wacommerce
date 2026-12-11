import { ONBOARDING_STEPS, type OnboardingStep, type SellerStatus } from "@wacommerce/shared";
import type { Item } from "./db";

export interface OnboardingState {
  status: SellerStatus | "NEW";
  steps: Record<OnboardingStep, { complete: boolean }>;
  nextStep: OnboardingStep;
}

/** Mirrors NEXT_PUBLIC_FEATURE_WHATSAPP_CONNECT on the dashboard. */
export const whatsappConnectEnabled = () => process.env.FEATURE_WHATSAPP_CONNECT === "true";

/** Attributes GET /onboarding needs from each item (keeps the query small). */
export const ONBOARDING_PROJECTION = ["SK", "active", "status", "termsAcceptedAt", "onboardingStep"];

/**
 * Work out each step's completion from the seller's items.
 * Pure function so it is easy to test.
 */
export function computeOnboarding(
  items: Item[],
  opts: { whatsappEnabled?: boolean } = { whatsappEnabled: whatsappConnectEnabled() },
): OnboardingState {
  const bySk = (sk: string) => items.find((i) => i.SK === sk);
  const profile = bySk("PROFILE");
  const settings = bySk("SETTINGS");
  const payments = bySk("PAYMENTS");
  const whatsapp = bySk("WHATSAPP");
  const hasActiveProduct = items.some(
    (i) => typeof i.SK === "string" && i.SK.startsWith("PRODUCT#") && i.active !== false,
  );

  const steps: OnboardingState["steps"] = {
    welcome: { complete: Boolean(profile?.termsAcceptedAt) },
    profile: { complete: Boolean(profile) },
    products: { complete: hasActiveProduct },
    settings: { complete: Boolean(settings) },
    payments: { complete: payments?.status === "CONNECTED" },
    whatsapp: { complete: whatsapp?.status === "CONNECTED" },
    done: { complete: profile?.status === "READY" },
  };

  // While WhatsApp connection is switched off, the step is optional and skipped.
  const required = ONBOARDING_STEPS.filter((s) => s !== "done" && (s !== "whatsapp" || opts.whatsappEnabled));
  const nextStep = required.find((s) => !steps[s].complete) ?? "done";

  return {
    status: profile ? (profile.status as SellerStatus) : "NEW",
    steps,
    nextStep,
  };
}
