import { getAuth, type AuthedEvent } from "../lib/auth";
import { SK, queryItems, updateItem, nowIso } from "../lib/db";
import { json, withHandler } from "../lib/http";
import { ONBOARDING_PROJECTION, computeOnboarding } from "../lib/onboarding";

/** GET /onboarding: each step's completion and the next step to show. */
export const handler = withHandler<AuthedEvent>(async (event) => {
  const { sellerId } = getAuth(event);
  const items = await queryItems(sellerId, undefined, ONBOARDING_PROJECTION);
  const state = computeOnboarding(items);
  const profile = items.find((i) => i.SK === SK.profile);
  if (!profile) return json(200, state);

  // Every required step is done: the seller becomes READY. READY is never taken away,
  // so a seller who later hides all their products keeps their dashboard.
  const becomesReady = state.nextStep === "done" && profile.status !== "READY";

  // Keep the stored hint in step with the computed state (cheap, only when it changed).
  if (becomesReady || profile.onboardingStep !== state.nextStep) {
    await updateItem(sellerId, SK.profile, {
      onboardingStep: state.nextStep,
      ...(becomesReady ? { status: "READY" } : {}),
      updatedAt: nowIso(),
    });
  }

  if (becomesReady) {
    return json(200, { ...state, status: "READY", steps: { ...state.steps, done: { complete: true } } });
  }
  return json(200, state);
});

