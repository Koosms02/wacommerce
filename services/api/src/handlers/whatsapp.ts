import { randomInt } from "node:crypto";
import {
  DisplayNameInput,
  MAX_UPLOAD_BYTES,
  WHATSAPP_PHOTO_TYPES,
  WhatsAppConnectInput,
  WhatsAppProfileInput,
  type WhatsAppBusinessProfile,
  type WhatsAppView,
} from "@wacommerce/shared";
import { getAuth, requireOwner, type AuthContext, type AuthedEvent } from "../lib/auth";
import { SK, findSellerIdByPhoneNumberId, getItem, nowIso, putItem, updateItem, type Item } from "../lib/db";
import { HttpError, badRequest, notFound } from "../lib/errors";
import { json, parseBody, withHandler } from "../lib/http";
import { MetaError, meta, type MetaBusinessProfile, type PhoneNumberInfo } from "../lib/meta";
import { whatsappConnectEnabled } from "../lib/onboarding";
import { isSellerKey, storage } from "../lib/s3";
import { secrets } from "../lib/ssm";

export const metaTokenParam = (sellerId: string) => `/app/sellers/${sellerId}/meta-token`;
export const whatsappPinParam = (sellerId: string) => `/app/sellers/${sellerId}/whatsapp-pin`;

function requireEnv(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`${name} is not set`);
  return v;
}

/** Turn Graph API failures into messages a seller can act on. Logs only codes. */
function friendly(err: unknown): unknown {
  if (!(err instanceof MetaError)) return err;
  console.error(JSON.stringify({ level: "error", msg: "graph api error", status: err.status, code: err.code }));
  if (err.code === 133005) {
    return new HttpError(
      409,
      "WHATSAPP_PIN_MISMATCH",
      "This number has two-step verification turned on. Turn it off in WhatsApp Manager, then connect again.",
    );
  }
  if (err.code === 133016) {
    return new HttpError(429, "WHATSAPP_REGISTER_LIMIT", "Meta has paused setup for this number for up to 72 hours. Please try again later.");
  }
  if (err.status === 0) return new HttpError(503, "META_UNAVAILABLE", "We could not reach WhatsApp. Please try again.");
  return new HttpError(502, "META_ERROR", "WhatsApp did not accept the request. Please try again.");
}

async function call<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    throw friendly(err);
  }
}

function toProfile(p: MetaBusinessProfile): WhatsAppBusinessProfile {
  return {
    about: p.about,
    description: p.description,
    address: p.address,
    email: p.email,
    websites: p.websites ?? [],
    vertical: p.vertical,
    profilePictureUrl: p.profile_picture_url,
  };
}

/** Public view of the WHATSAPP item. Token and PIN parameter names stay internal. */
function toView(item: Item, extra: Partial<WhatsAppView> = {}): WhatsAppView {
  return {
    connected: item.status === "CONNECTED",
    connectEnabled: whatsappConnectEnabled(),
    phoneNumberId: item.phoneNumberId as string,
    wabaId: item.wabaId as string,
    displayPhoneNumber: item.displayPhoneNumber as string | undefined,
    displayName: item.displayName as string | undefined,
    nameStatus: item.nameStatus as string | undefined,
    qualityRating: item.qualityRating as string | undefined,
    pendingDisplayName: item.pendingDisplayName as string | undefined,
    pendingNameStatus: item.pendingNameStatus as string | undefined,
    connectedAt: item.connectedAt as string | undefined,
    ...extra,
  };
}

function phoneFields(info: PhoneNumberInfo) {
  return {
    displayPhoneNumber: info.display_phone_number,
    displayName: info.verified_name,
    nameStatus: info.name_status,
    qualityRating: info.quality_rating,
  };
}

async function loadConnected(sellerId: string): Promise<{ item: Item; token: string }> {
  const item = await getItem(sellerId, SK.whatsapp);
  if (!item || item.status !== "CONNECTED") {
    throw new HttpError(409, "WHATSAPP_NOT_CONNECTED", "Connect your WhatsApp number first");
  }
  return { item, token: await secrets.get(item.tokenParamName as string) };
}

/* ---------- POST /seller/whatsapp/connect ---------- */

async function connect(auth: AuthContext, event: AuthedEvent) {
  requireOwner(auth);
  if (!whatsappConnectEnabled()) {
    throw new HttpError(403, "FEATURE_DISABLED", "WhatsApp connection opens soon.");
  }
  const { code, wabaId, phoneNumberId } = parseBody(event, WhatsAppConnectInput);
  const { sellerId } = auth;

  if (!(await getItem(sellerId, SK.profile))) {
    throw new HttpError(409, "PROFILE_REQUIRED", "Set up your business profile first");
  }

  const owner = await findSellerIdByPhoneNumberId(phoneNumberId);
  if (owner && owner !== sellerId) {
    throw new HttpError(409, "PHONE_IN_USE", "This WhatsApp number is already connected to another shop.");
  }

  // 1. Exchange the code (valid for 5 minutes) for the business token.
  const appSecret = await secrets.get(requireEnv("META_APP_SECRET_PARAM"));
  let token: string;
  try {
    token = await meta.exchangeCode(code, requireEnv("META_APP_ID"), appSecret);
  } catch (err) {
    if (err instanceof MetaError && err.status !== 0) {
      throw new HttpError(400, "WHATSAPP_CODE_INVALID", "The WhatsApp sign-in expired. Please connect again.");
    }
    throw friendly(err);
  }

  // The IDs come from the browser: make sure this token really owns that number.
  const numbers = await call(() => meta.listPhoneNumberIds(wabaId, token));
  if (!numbers.includes(phoneNumberId)) {
    throw badRequest("That phone number does not belong to the WhatsApp account you connected.");
  }

  // 2. Token goes straight to Parameter Store.
  const tokenParamName = metaTokenParam(sellerId);
  await secrets.put(tokenParamName, token, "Meta business token (WhatsApp)");

  // 3. Subscribe our app to the seller's WABA (webhooks for later phases).
  await call(() => meta.subscribeApp(wabaId, token));

  // 4. Register the number with a 6-digit PIN (reuse ours if we already set one).
  const pinParamName = whatsappPinParam(sellerId);
  let pin = await secrets.get(pinParamName).catch(() => "");
  if (!/^\d{6}$/.test(pin)) {
    pin = String(randomInt(0, 1_000_000)).padStart(6, "0");
    await secrets.put(pinParamName, pin, "WhatsApp two-step verification PIN");
  }
  let registerTimedOut = false;
  try {
    await meta.register(phoneNumberId, pin, token);
  } catch (err) {
    // No answer in time: Meta may still have registered the number. Check below.
    if (!(err instanceof MetaError && err.status === 0)) throw friendly(err);
    console.warn(JSON.stringify({ level: "warn", msg: "whatsapp register timed out, checking number status" }));
    registerTimedOut = true;
  }

  // 5. Read name, review status, number and quality; save with the GSI1 lookup keys.
  const info = await call(() => meta.getPhoneNumber(phoneNumberId, token));
  if (registerTimedOut && info.status !== "CONNECTED") {
    throw new HttpError(503, "WHATSAPP_UNAVAILABLE", "WhatsApp is taking long to set up your number. Please try again in a minute.");
  }
  const now = nowIso();
  const item: Item = {
    wabaId,
    phoneNumberId,
    ...phoneFields(info),
    tokenParamName,
    pinParamName,
    status: "CONNECTED",
    connectedAt: now,
    updatedAt: now,
    GSI1PK: `PHONE#${phoneNumberId}`,
    GSI1SK: `SELLER#${sellerId}`,
  };
  await putItem(sellerId, SK.whatsapp, item, "upsert");
  return json(200, { whatsapp: toView(item) });
}

/* ---------- GET /seller/whatsapp ---------- */

async function getStatus(auth: AuthContext) {
  const item = await getItem(auth.sellerId, SK.whatsapp);
  if (!item || item.status !== "CONNECTED") {
    return json(200, { whatsapp: { connected: false, connectEnabled: whatsappConnectEnabled() } satisfies WhatsAppView });
  }

  let info: PhoneNumberInfo;
  let profile: MetaBusinessProfile;
  try {
    const token = await secrets.get(item.tokenParamName as string);
    [info, profile] = await Promise.all([
      meta.getPhoneNumber(item.phoneNumberId as string, token),
      meta.getBusinessProfile(item.phoneNumberId as string, token),
    ]);

    // After Meta approves a new display name, the number must be registered
    // again (within 14 days) for the name to take effect.
    const pending = item.pendingDisplayName as string | undefined;
    const update: Item = { ...phoneFields(info), pendingNameStatus: info.new_name_status, updatedAt: nowIso() };
    if (pending && info.name_status === "APPROVED" && info.verified_name === pending) {
      const pin = await secrets.get(item.pinParamName as string);
      await meta.register(item.phoneNumberId as string, pin, token);
      Object.assign(update, { pendingDisplayName: null, pendingNameStatus: null, reRegisteredAt: nowIso() });
    }
    await updateItem(auth.sellerId, SK.whatsapp, update);
    Object.assign(item, update);
  } catch (err) {
    friendly(err); // logs the code
    return json(200, { whatsapp: toView(item, { stale: true }) });
  }
  return json(200, {
    whatsapp: toView(
      { ...item, pendingDisplayName: item.pendingDisplayName ?? undefined, pendingNameStatus: item.pendingNameStatus ?? undefined },
      { businessProfile: toProfile(profile) },
    ),
  });
}

/* ---------- PUT /seller/whatsapp/profile ---------- */

async function updateProfile(auth: AuthContext, event: AuthedEvent) {
  const input = parseBody(event, WhatsAppProfileInput);
  const { item, token } = await loadConnected(auth.sellerId);
  const phoneNumberId = item.phoneNumberId as string;

  let profilePictureHandle: string | undefined;
  if (input.profilePhotoKey) {
    const key = input.profilePhotoKey;
    const head = isSellerKey(auth.sellerId, key) ? await storage.head(key) : null;
    if (!head) throw badRequest("Upload the photo again", { profilePhotoKey: "Upload the photo again" });
    if (!(WHATSAPP_PHOTO_TYPES as readonly string[]).includes(head.contentType) || head.size > MAX_UPLOAD_BYTES) {
      throw badRequest("Use a JPG or PNG photo under 5 MB", { profilePhotoKey: "Use a JPG or PNG photo under 5 MB" });
    }
    const bytes = await storage.getBytes(key);
    profilePictureHandle = await call(() =>
      meta.uploadProfilePhoto(requireEnv("META_APP_ID"), token, bytes, head.contentType),
    );
  }

  const payload = {
    about: input.about,
    description: input.description,
    address: input.address,
    email: input.email || undefined,
    websites: input.websites.length ? input.websites : undefined,
    vertical: input.vertical,
    profile_picture_handle: profilePictureHandle,
  };
  await call(() =>
    meta.updateBusinessProfile(
      phoneNumberId,
      token,
      Object.fromEntries(Object.entries(payload).filter(([, v]) => v !== undefined)),
    ),
  );
  const fresh = await call(() => meta.getBusinessProfile(phoneNumberId, token));
  return json(200, { businessProfile: toProfile(fresh) });
}

/* ---------- POST /seller/whatsapp/display-name ---------- */

async function requestDisplayName(auth: AuthContext, event: AuthedEvent) {
  requireOwner(auth);
  const { displayName } = parseBody(event, DisplayNameInput);
  const { item, token } = await loadConnected(auth.sellerId);
  await call(() => meta.requestDisplayName(item.phoneNumberId as string, displayName, token));
  const update = {
    pendingDisplayName: displayName,
    pendingNameStatus: "PENDING_REVIEW",
    displayNameSubmittedAt: nowIso(),
    updatedAt: nowIso(),
  };
  await updateItem(auth.sellerId, SK.whatsapp, update);
  return json(200, { whatsapp: toView({ ...item, ...update }) });
}

export const handler = withHandler<AuthedEvent>(async (event) => {
  const auth = getAuth(event);
  switch (event.routeKey) {
    case "GET /seller/whatsapp":
      return getStatus(auth);
    case "POST /seller/whatsapp/connect":
      return connect(auth, event);
    case "PUT /seller/whatsapp/profile":
      return updateProfile(auth, event);
    case "POST /seller/whatsapp/display-name":
      return requestDisplayName(auth, event);
    default:
      throw notFound();
  }
});
