import { ProfileInput, SettingsInput } from "@wacommerce/shared";
import { getAuth, type AuthContext, type AuthedEvent } from "../lib/auth";
import { SK, getItem, isConditionFailed, nowIso, putItem, stripKeys, type Item } from "../lib/db";
import { HttpError, conflict, notFound } from "../lib/errors";
import { json, parseBody, withHandler } from "../lib/http";

/** Turn "" into undefined so cleared optional fields are removed, not stored empty. */
function blankToUndefined<T extends Record<string, unknown>>(obj: T): T {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) out[k] = v === "" ? undefined : v;
  return out as T;
}

/* ---------- Profile ---------- */

async function getProfile(auth: AuthContext) {
  const item = await getItem(auth.sellerId, SK.profile);
  return json(200, { profile: item ? stripKeys(item) : null });
}

/**
 * PUT /seller/profile. The first PUT creates the seller and needs termsAccepted: true.
 * Later PUTs replace the editable fields and keep the system fields.
 */
async function putProfile(auth: AuthContext, event: AuthedEvent) {
  const { termsAccepted, ...fields } = parseBody(event, ProfileInput);
  const editable = blankToUndefined(fields);
  const existing = await getItem(auth.sellerId, SK.profile);
  const now = nowIso();

  if (!existing) {
    if (termsAccepted !== true) {
      const msg = "Please accept the terms to continue";
      throw new HttpError(400, "TERMS_REQUIRED", msg, { termsAccepted: msg });
    }
    const profile: Item = {
      ...editable,
      onboardingStep: "products",
      status: "ONBOARDING",
      termsAcceptedAt: now,
      createdAt: now,
      updatedAt: now,
    };
    try {
      await putItem(auth.sellerId, SK.profile, profile, "create");
    } catch (err) {
      if (isConditionFailed(err)) throw conflict("Your profile was just created. Refresh and try again.");
      throw err;
    }
    return json(201, { profile });
  }

  const profile: Item = {
    ...editable,
    onboardingStep: existing.onboardingStep,
    status: existing.status,
    termsAcceptedAt: existing.termsAcceptedAt,
    createdAt: existing.createdAt,
    updatedAt: now,
  };
  await putItem(auth.sellerId, SK.profile, profile, "replace");
  return json(200, { profile });
}

/* ---------- Settings ---------- */

async function getSettings(auth: AuthContext) {
  const item = await getItem(auth.sellerId, SK.settings);
  return json(200, { settings: item ? stripKeys(item) : null });
}

async function putSettings(auth: AuthContext, event: AuthedEvent) {
  const input = blankToUndefined(parseBody(event, SettingsInput));
  const profile = await getItem(auth.sellerId, SK.profile);
  if (!profile) {
    throw new HttpError(409, "PROFILE_REQUIRED", "Set up your business profile first");
  }
  const settings: Item = { ...input, updatedAt: nowIso() };
  await putItem(auth.sellerId, SK.settings, settings, "upsert");
  return json(200, { settings });
}

/* ---------- Router ---------- */

export const handler = withHandler<AuthedEvent>(async (event) => {
  const auth = getAuth(event);
  switch (event.routeKey) {
    case "GET /seller/profile":
      return getProfile(auth);
    case "PUT /seller/profile":
      return putProfile(auth, event);
    case "GET /seller/settings":
      return getSettings(auth);
    case "PUT /seller/settings":
      return putSettings(auth, event);
    default:
      throw notFound();
  }
});
