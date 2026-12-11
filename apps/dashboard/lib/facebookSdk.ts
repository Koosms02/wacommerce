"use client";

/** Minimal typings for the parts of the Facebook JS SDK we use. */
export interface FBLoginResponse {
  status?: string;
  authResponse?: { code?: string } | null;
}
export interface FacebookSdk {
  init(opts: { appId: string; autoLogAppEvents?: boolean; xfbml?: boolean; version: string }): void;
  login(cb: (r: FBLoginResponse) => void, opts: Record<string, unknown>): void;
}

declare global {
  interface Window {
    FB?: FacebookSdk;
    fbAsyncInit?: () => void;
  }
}

let loading: Promise<FacebookSdk> | null = null;

/** Load and initialise the SDK once. */
export function loadFacebookSdk(appId: string, version: string): Promise<FacebookSdk> {
  if (loading) return loading;
  loading = new Promise<FacebookSdk>((resolve, reject) => {
    if (window.FB) {
      window.FB.init({ appId, autoLogAppEvents: true, xfbml: false, version });
      return resolve(window.FB);
    }
    window.fbAsyncInit = () => {
      window.FB!.init({ appId, autoLogAppEvents: true, xfbml: false, version });
      resolve(window.FB!);
    };
    const script = document.createElement("script");
    script.src = "https://connect.facebook.net/en_US/sdk.js";
    script.async = true;
    script.defer = true;
    script.crossOrigin = "anonymous";
    script.onerror = () => {
      loading = null;
      reject(new Error("Could not load Facebook. Check your connection and try again."));
    };
    document.body.appendChild(script);
  });
  return loading;
}

export type SignupEvent =
  | { kind: "finish"; wabaId?: string; phoneNumberId?: string }
  | { kind: "cancel"; step?: string }
  | { kind: "error"; message?: string };

/**
 * Parse an Embedded Signup `message` event. Accepts facebook.com origins only.
 * Handles v4 (waba_id) and v5 (messaging_account_ids) finish payloads.
 */
export function parseSignupMessage(event: MessageEvent): SignupEvent | null {
  let host: string;
  try {
    host = new URL(event.origin).hostname;
  } catch {
    return null;
  }
  if (host !== "facebook.com" && !host.endsWith(".facebook.com")) return null;
  let msg: { type?: string; event?: string; data?: Record<string, unknown> };
  try {
    msg = typeof event.data === "string" ? JSON.parse(event.data) : event.data;
  } catch {
    return null;
  }
  if (msg?.type !== "WA_EMBEDDED_SIGNUP") return null;
  const data = msg.data ?? {};
  if (typeof msg.event === "string" && msg.event.startsWith("FINISH")) {
    const ids = data.messaging_account_ids;
    return {
      kind: "finish",
      wabaId: (data.waba_id as string) ?? (Array.isArray(ids) ? (ids[0] as string) : undefined),
      phoneNumberId: data.phone_number_id as string | undefined,
    };
  }
  if (msg.event === "CANCEL") return { kind: "cancel", step: data.current_step as string | undefined };
  if (msg.event === "ERROR") return { kind: "error", message: data.error_message as string | undefined };
  return null;
}
