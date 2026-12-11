import { getAuth, type AuthedEvent } from "../lib/auth";
import { SK, queryItems, updateItem, nowIso } from "../lib/db";
import { json, withHandler } from "../lib/http";
import { ONBOARDING_PROJECTION, computeOnboarding } from "../lib/onboarding";

/** GET /onboarding: each step's completion and the next step to show. */
export const handler = withHandler<AuthedEvent>(async (event) => {
  const { sellerId } = getAuth(event);
  const items = await queryItems(sellerId, undefined, ONBOARDING_PROJECTION);
  const state = computeOnboarding(items);

  // Keep the stored hint in step with the computed state (cheap, only when it changed).
  const profile = items.find((i) => i.SK === SK.profile);
  if (profile && profile.onboardingStep !== state.nextStep) {
    await updateItem(sellerId, SK.profile, { onboardingStep: state.nextStep, updatedAt: nowIso() });
  }

  return json(200, state);
});

