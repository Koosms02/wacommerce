/** Onboarding wizard steps, in order. */
export const ONBOARDING_STEPS = [
  "welcome",
  "profile",
  "products",
  "settings",
  "payments",
  "whatsapp",
  "done",
] as const;
export type OnboardingStep = (typeof ONBOARDING_STEPS)[number];

export const SELLER_STATUSES = ["ONBOARDING", "READY"] as const;
export type SellerStatus = (typeof SELLER_STATUSES)[number];

export const ROLES = ["owner", "staff"] as const;
export type Role = (typeof ROLES)[number];

export const BUSINESS_CATEGORIES = [
  "clothing_fashion",
  "beauty_cosmetics",
  "hair",
  "food_bakery",
  "groceries",
  "electronics",
  "home_decor",
  "crafts_gifts",
  "health_wellness",
  "kids_baby",
  "other",
] as const;
export type BusinessCategory = (typeof BUSINESS_CATEGORIES)[number];

export const BUSINESS_CATEGORY_LABELS: Record<BusinessCategory, string> = {
  clothing_fashion: "Clothing and fashion",
  beauty_cosmetics: "Beauty and cosmetics",
  hair: "Hair and wigs",
  food_bakery: "Food and baking",
  groceries: "Groceries",
  electronics: "Electronics",
  home_decor: "Home and decor",
  crafts_gifts: "Crafts and gifts",
  health_wellness: "Health and wellness",
  kids_baby: "Kids and baby",
  other: "Other",
};

export const LANGUAGES = [
  "en",
  "zu",
  "xh",
  "af",
  "st",
  "tn",
  "other",
] as const;
export type Language = (typeof LANGUAGES)[number];

export const LANGUAGE_LABELS: Record<Language, string> = {
  en: "English",
  zu: "isiZulu",
  xh: "isiXhosa",
  af: "Afrikaans",
  st: "Sesotho",
  tn: "Setswana",
  other: "Other",
};

export const TONES = ["friendly", "professional", "playful"] as const;
export type Tone = (typeof TONES)[number];

export const IMPORT_STATUSES = ["PENDING", "PROCESSING", "DONE", "FAILED"] as const;
export type ImportStatus = (typeof IMPORT_STATUSES)[number];

export const UPLOAD_CONTENT_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/pdf",
] as const;
export type UploadContentType = (typeof UPLOAD_CONTENT_TYPES)[number];

/** 5 MB per file (owner decision; the original brief said 10 MB). */
export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
export const MAX_UPLOAD_FILES = 10;

/** Import items expire 7 days after creation (DynamoDB TTL). */
export const IMPORT_TTL_SECONDS = 7 * 24 * 60 * 60;

/** Most products a single import may produce or confirm. */
export const MAX_IMPORT_PRODUCTS = 100;

/** ULIDs (product and import IDs): 26 Crockford base32 characters. */
export const ULID_RE = /^[0-9A-HJKMNP-TV-Z]{26}$/;

/** WhatsApp business profile `vertical` values (Meta Cloud API). */
export const WHATSAPP_VERTICALS = [
  "RETAIL",
  "APPAREL",
  "BEAUTY",
  "GROCERY",
  "RESTAURANT",
  "HEALTH",
  "EDU",
  "EVENT_PLAN",
  "ENTERTAIN",
  "PROF_SERVICES",
  "AUTO",
  "TRAVEL",
  "HOTEL",
  "FINANCE",
  "NONPROFIT",
  "OTHER",
] as const;
export type WhatsAppVertical = (typeof WHATSAPP_VERTICALS)[number];

export const WHATSAPP_VERTICAL_LABELS: Record<WhatsAppVertical, string> = {
  RETAIL: "Shopping and retail",
  APPAREL: "Clothing and apparel",
  BEAUTY: "Beauty, spa and salon",
  GROCERY: "Food and grocery",
  RESTAURANT: "Restaurant",
  HEALTH: "Medical and health",
  EDU: "Education",
  EVENT_PLAN: "Event planning and service",
  ENTERTAIN: "Entertainment",
  PROF_SERVICES: "Professional services",
  AUTO: "Automotive",
  TRAVEL: "Travel and transportation",
  HOTEL: "Hotel and lodging",
  FINANCE: "Finance and banking",
  NONPROFIT: "Non-profit",
  OTHER: "Other",
};

/** Profile photo types Meta's upload API accepts. */
export const WHATSAPP_PHOTO_TYPES = ["image/jpeg", "image/png"] as const;

export const CURRENCY = "ZAR" as const;
