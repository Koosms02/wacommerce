/**
 * Meta Graph API (WhatsApp Cloud API). Endpoints checked against Meta's docs on
 * 2026-12-10 (Embedded Signup v4, Graph API v27.0):
 *  - GET  /oauth/access_token?client_id&client_secret&code      (code TTL: 5 minutes)
 *  - GET  /<WABA_ID>/phone_numbers
 *  - POST /<WABA_ID>/subscribed_apps
 *  - POST /<PHONE_NUMBER_ID>/register {messaging_product, pin}   (max 10 per 72 h)
 *  - GET  /<PHONE_NUMBER_ID>?fields=verified_name,name_status,display_phone_number,quality_rating,...
 *  - GET/POST /<PHONE_NUMBER_ID>/whatsapp_business_profile
 *  - POST /<APP_ID>/uploads + POST /upload:<id>  (resumable upload, profile photo handle)
 *  - POST /<PHONE_NUMBER_ID>?new_display_name=...
 * Tokens are only ever sent in headers/bodies to graph.facebook.com and never logged.
 */

export class MetaError extends Error {
  constructor(
    public readonly status: number,
    /** Graph error code, e.g. 133005 (two-step PIN mismatch), 133016 (register rate limit). */
    public readonly code: number | undefined,
    message: string,
  ) {
    super(message);
    this.name = "MetaError";
  }
}

const GRAPH = "https://graph.facebook.com";

function version(): string {
  const v = process.env.META_GRAPH_VERSION;
  if (!v) throw new Error("META_GRAPH_VERSION is not set");
  return v;
}

type Query = Record<string, string | number | undefined>;

async function graph<T>(
  method: "GET" | "POST",
  path: string,
  opts: { token?: string; query?: Query; json?: unknown; headers?: Record<string, string>; body?: BodyInit } = {},
): Promise<T> {
  const url = new URL(`${GRAPH}/${version()}/${path}`);
  for (const [k, v] of Object.entries(opts.query ?? {})) if (v !== undefined) url.searchParams.set(k, String(v));
  const headers: Record<string, string> = { ...(opts.headers ?? {}) };
  if (opts.token) headers.authorization = `Bearer ${opts.token}`;
  let body = opts.body;
  if (opts.json !== undefined) {
    headers["content-type"] = "application/json";
    body = JSON.stringify(opts.json);
  }

  let res: Response;
  try {
    res = await fetch(url, { method, headers, body, signal: AbortSignal.timeout(10_000) });
  } catch {
    throw new MetaError(0, undefined, "Could not reach Meta");
  }
  const data = (await res.json().catch(() => ({}))) as { error?: { code?: number; message?: string } } & T;
  if (!res.ok || data.error) {
    throw new MetaError(res.status, data.error?.code, data.error?.message ?? `Graph API error ${res.status}`);
  }
  return data;
}

export interface PhoneNumberInfo {
  id: string;
  display_phone_number?: string;
  verified_name?: string;
  name_status?: string;
  quality_rating?: string;
  new_display_name?: string;
  new_name_status?: string;
  status?: string;
}

const PHONE_FIELDS =
  "id,display_phone_number,verified_name,name_status,quality_rating,new_display_name,new_name_status,status";

const PROFILE_FIELDS = "about,address,description,email,profile_picture_url,websites,vertical";

export interface MetaBusinessProfile {
  about?: string;
  address?: string;
  description?: string;
  email?: string;
  profile_picture_url?: string;
  websites?: string[];
  vertical?: string;
}

export const meta = {
  /** Exchange the Embedded Signup code for a business integration system user token. */
  async exchangeCode(code: string, appId: string, appSecret: string): Promise<string> {
    const res = await graph<{ access_token?: string }>("GET", "oauth/access_token", {
      query: { client_id: appId, client_secret: appSecret, code },
    });
    if (!res.access_token) throw new MetaError(500, undefined, "No access token in response");
    return res.access_token;
  },

  async listPhoneNumberIds(wabaId: string, token: string): Promise<string[]> {
    const res = await graph<{ data?: { id: string }[] }>("GET", `${wabaId}/phone_numbers`, {
      token,
      query: { fields: "id", limit: 100 },
    });
    return (res.data ?? []).map((p) => p.id);
  },

  async subscribeApp(wabaId: string, token: string): Promise<void> {
    await graph("POST", `${wabaId}/subscribed_apps`, { token });
  },

  async register(phoneNumberId: string, pin: string, token: string): Promise<void> {
    await graph("POST", `${phoneNumberId}/register`, { token, json: { messaging_product: "whatsapp", pin } });
  },

  async getPhoneNumber(phoneNumberId: string, token: string): Promise<PhoneNumberInfo> {
    return graph<PhoneNumberInfo>("GET", phoneNumberId, { token, query: { fields: PHONE_FIELDS } });
  },

  async getBusinessProfile(phoneNumberId: string, token: string): Promise<MetaBusinessProfile> {
    const res = await graph<{ data?: (MetaBusinessProfile & { business_profile?: MetaBusinessProfile })[] }>(
      "GET",
      `${phoneNumberId}/whatsapp_business_profile`,
      { token, query: { fields: PROFILE_FIELDS } },
    );
    // Docs show both a flat item and one nested under `business_profile`.
    const item = res.data?.[0];
    return item?.business_profile ?? item ?? {};
  },

  async updateBusinessProfile(
    phoneNumberId: string,
    token: string,
    profile: Omit<MetaBusinessProfile, "profile_picture_url"> & { profile_picture_handle?: string },
  ): Promise<void> {
    await graph("POST", `${phoneNumberId}/whatsapp_business_profile`, {
      token,
      json: { messaging_product: "whatsapp", ...profile },
    });
  },

  /** Resumable Upload API: returns a handle for profile_picture_handle. */
  async uploadProfilePhoto(appId: string, token: string, bytes: Uint8Array, contentType: string): Promise<string> {
    const session = await graph<{ id?: string }>("POST", `${appId}/uploads`, {
      token,
      query: { file_name: "profile", file_length: bytes.byteLength, file_type: contentType },
    });
    if (!session.id) throw new MetaError(500, undefined, "No upload session");
    const done = await graph<{ h?: string }>("POST", session.id, {
      headers: { authorization: `OAuth ${token}`, file_offset: "0" },
      body: bytes as unknown as BodyInit,
    });
    if (!done.h) throw new MetaError(500, undefined, "No upload handle");
    return done.h;
  },

  async requestDisplayName(phoneNumberId: string, name: string, token: string): Promise<void> {
    await graph("POST", phoneNumberId, { token, query: { new_display_name: name } });
  },
};
