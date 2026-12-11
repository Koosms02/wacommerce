/** Product name shown in the UI. Change in one place. */
export const APP_NAME = "Shop Assistant";

export const FEATURE_WHATSAPP_CONNECT = process.env.NEXT_PUBLIC_FEATURE_WHATSAPP_CONNECT === "true";

/** Meta Embedded Signup (only used when FEATURE_WHATSAPP_CONNECT is on). */
export const META_APP_ID = process.env.NEXT_PUBLIC_META_APP_ID ?? "";
export const META_ES_CONFIG_ID = process.env.NEXT_PUBLIC_META_ES_CONFIG_ID ?? "";
export const META_GRAPH_VERSION = process.env.NEXT_PUBLIC_META_GRAPH_VERSION ?? "";
