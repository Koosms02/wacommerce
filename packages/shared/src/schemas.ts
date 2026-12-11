import { z } from "zod";
import {
  BUSINESS_CATEGORIES,
  LANGUAGES,
  MAX_IMPORT_PRODUCTS,
  MAX_UPLOAD_BYTES,
  MAX_UPLOAD_FILES,
  ONBOARDING_STEPS,
  TONES,
  UPLOAD_CONTENT_TYPES,
  WHATSAPP_VERTICALS,
} from "./constants";

/** Money is always integer cents in ZAR. Never floats. */
export const Cents = z
  .number({ error: "Enter an amount" })
  .int("Must be a whole number of cents")
  .nonnegative("Cannot be negative")
  .max(100_000_000_00, "Too large");

const tooLong = (max: number) => `Keep this under ${max} characters`;
const trimmed = (max: number) => z.string({ error: "Enter text" }).trim().max(max, tooLong(max));
const required = (max: number, label = "This field") =>
  z
    .string({ error: `${label} is required` })
    .trim()
    .min(1, `${label} is required`)
    .max(max, tooLong(max));

/* ---------- Seller profile ---------- */

export const ProfileInput = z.object({
  businessName: required(80, "Business name"),
  category: z.enum(BUSINESS_CATEGORIES, { error: "Choose a category" }),
  area: required(80, "Area"),
  description: trimmed(500).optional(),
  email: z.email("Enter a valid email").optional().or(z.literal("")),
  website: z.url("Enter a valid web address").optional().or(z.literal("")),
  languages: z
    .array(z.enum(LANGUAGES, { error: "Choose a language from the list" }), {
      error: "Choose at least one language",
    })
    .min(1, "Choose at least one language"),
  /** Required (and must be true) on the first PUT that creates the seller. */
  termsAccepted: z.boolean().optional(),
});
export type ProfileInput = z.infer<typeof ProfileInput>;

export const Profile = ProfileInput.omit({ termsAccepted: true }).extend({
  onboardingStep: z.enum(ONBOARDING_STEPS),
  status: z.enum(["ONBOARDING", "READY"]),
  termsAcceptedAt: z.string(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type Profile = z.infer<typeof Profile>;

/* ---------- Bot settings ---------- */

export const DeliveryOption = z.object({
  name: required(60, "Name"),
  feeCents: Cents,
  areas: z.array(trimmed(80)).max(50).default([]),
});
export type DeliveryOption = z.infer<typeof DeliveryOption>;

export const SettingsInput = z.object({
  tone: z.enum(TONES, { error: "Choose a tone" }),
  deliveryOptions: z.array(DeliveryOption).max(20).default([]),
  collectionAddress: trimmed(300).optional(),
  returnPolicy: trimmed(1000).optional(),
  openingHours: trimmed(300).optional(),
  handoverRules: trimmed(1000).optional(),
});
export type SettingsInput = z.infer<typeof SettingsInput>;

/* ---------- Products ---------- */

export const Variant = z.object({
  name: required(60, "Variant name"),
  priceCents: Cents.optional(),
});
export type Variant = z.infer<typeof Variant>;

export const ProductInput = z.object({
  name: required(120, "Product name"),
  description: trimmed(1000).optional(),
  priceCents: Cents,
  variants: z.array(Variant).max(50).default([]),
  /** null means stock is not tracked. */
  stock: z.number().int().nonnegative().nullable().default(null),
  imageKeys: z.array(z.string().min(1)).max(10).default([]),
  active: z.boolean().default(true),
});
export type ProductInput = z.infer<typeof ProductInput>;

export const Product = ProductInput.extend({
  productId: z.string(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type Product = z.infer<typeof Product>;

/** A product as the API returns it: short-lived URLs to show its photos. */
export type ProductView = Product & { imageUrls: string[] };

/**
 * What the AI import returns. priceCents is null when the source did not show
 * a price; the AI must never invent one. The seller fills it in before confirming.
 */
export const DraftProduct = z.object({
  name: required(120, "Product name"),
  description: trimmed(1000).optional(),
  priceCents: Cents.nullable(),
  variants: z.array(Variant).max(50).optional(),
  stock: z.number().int().nonnegative().nullable().optional(),
  /** Uploaded photo(s) the product was found in, reused as product photos. */
  imageKeys: z.array(z.string().min(1)).max(10).optional(),
});
export type DraftProduct = z.infer<typeof DraftProduct>;

export interface ImportView {
  importId: string;
  status: "PENDING" | "PROCESSING" | "DONE" | "FAILED";
  draftProducts: (DraftProduct & { imageUrls?: string[] })[];
  error?: string;
  confirmedAt?: string;
}

/* ---------- Uploads and imports ---------- */

export const UploadRequest = z.object({
  files: z
    .array(
      z.object({
        name: required(200, "File name"),
        contentType: z.enum(UPLOAD_CONTENT_TYPES, {
          error: "Only images and PDFs are allowed",
        }),
        /** Bytes. Signed into the presigned URL so S3 rejects a different size. */
        size: z
          .number()
          .int()
          .positive("File is empty")
          .max(MAX_UPLOAD_BYTES, "Each file must be 5 MB or smaller"),
      }),
    )
    .min(1, "Choose at least one file")
    .max(MAX_UPLOAD_FILES, `At most ${MAX_UPLOAD_FILES} files`),
});
export type UploadRequest = z.infer<typeof UploadRequest>;

export const CreateImportRequest = z.object({
  sourceKeys: z.array(z.string().min(1)).min(1).max(MAX_UPLOAD_FILES),
});
export type CreateImportRequest = z.infer<typeof CreateImportRequest>;


export const ConfirmImportRequest = z.object({
  products: z
    .array(ProductInput)
    .min(1, "Keep at least one product")
    .max(MAX_IMPORT_PRODUCTS, `At most ${MAX_IMPORT_PRODUCTS} products at a time`),
});
export type ConfirmImportRequest = z.infer<typeof ConfirmImportRequest>;

/* ---------- Payments ---------- */

export const YocoKeyInput = z.object({
  secretKey: z
    .string()
    .trim()
    .regex(/^sk_(test|live)_[A-Za-z0-9]+$/, "This does not look like a Yoco secret key"),
});
export type YocoKeyInput = z.infer<typeof YocoKeyInput>;

/* ---------- WhatsApp ---------- */

export const WhatsAppConnectInput = z.object({
  code: z.string().min(1),
  wabaId: z.string().regex(/^\d+$/),
  phoneNumberId: z.string().regex(/^\d+$/),
});
export type WhatsAppConnectInput = z.infer<typeof WhatsAppConnectInput>;

export const DisplayNameInput = z.object({
  displayName: z
    .string({ error: "Display name is required" })
    .trim()
    .min(3, "Use at least 3 characters")
    .max(100, tooLong(100)),
});
export type DisplayNameInput = z.infer<typeof DisplayNameInput>;

/**
 * WhatsApp business profile. Limits follow Meta's documented/known limits
 * (address 256 is documented; about 139, description 512, email 128 and
 * 2 websites are Meta's long-standing limits).
 */
export const WhatsAppProfileInput = z.object({
  about: trimmed(139).optional(),
  description: trimmed(512).optional(),
  address: trimmed(256).optional(),
  email: z.email("Enter a valid email").max(128, tooLong(128)).optional().or(z.literal("")),
  websites: z
    .array(z.url("Enter a valid web address").max(256, tooLong(256)))
    .max(2, "At most 2 websites")
    .default([]),
  vertical: z.enum(WHATSAPP_VERTICALS, { error: "Choose a business type" }).optional(),
  /** An uploaded photo (key from POST /uploads) to set as the profile picture. */
  profilePhotoKey: z.string().min(1).optional(),
});
export type WhatsAppProfileInput = z.infer<typeof WhatsAppProfileInput>;

export interface WhatsAppBusinessProfile {
  about?: string;
  description?: string;
  address?: string;
  email?: string;
  websites?: string[];
  vertical?: string;
  profilePictureUrl?: string;
}

/** What GET /seller/whatsapp returns. Tokens and PINs never appear. */
export interface WhatsAppView {
  connected: boolean;
  /** False when the WhatsApp step is switched off (feature flag). */
  connectEnabled: boolean;
  phoneNumberId?: string;
  wabaId?: string;
  displayPhoneNumber?: string;
  displayName?: string;
  nameStatus?: string;
  qualityRating?: string;
  pendingDisplayName?: string;
  pendingNameStatus?: string;
  connectedAt?: string;
  businessProfile?: WhatsAppBusinessProfile;
  /** True if Meta could not be reached and the data shown is from our last save. */
  stale?: boolean;
}

/* ---------- Chats (WhatsApp inbox) ---------- */

/** WhatsApp's limit for a text message body. */
export const MAX_CHAT_TEXT = 4096;

/** WhatsApp only allows free-form replies within 24 hours of the customer's last message. */
export const REPLY_WINDOW_MS = 24 * 60 * 60 * 1000;

export const ChatMessageInput = z.object({
  text: z
    .string({ error: "Type a message" })
    .trim()
    .min(1, "Type a message")
    .max(MAX_CHAT_TEXT, `Keep it under ${MAX_CHAT_TEXT} characters`),
});
export type ChatMessageInput = z.infer<typeof ChatMessageInput>;

export type MessageDirection = "in" | "out";
export type MessageStatus = "received" | "sent" | "delivered" | "read" | "failed";

export interface ChatView {
  chatId: string;
  /** Customer's WhatsApp profile name, if they have one. */
  name?: string;
  /** Customer's number in international format, when WhatsApp shares it. */
  phone?: string;
  lastMessageAt: string;
  lastPreview: string;
  lastDirection: MessageDirection;
  /** Who sent the last message, when it was outgoing. */
  lastBy?: "ai" | "seller";
  unread: number;
  /** True while the 24-hour reply window is open. */
  canReply: boolean;
  /** When the reply window closes (ISO), if it is open. */
  replyUntil?: string;
  /** "ai": the assistant replies. "human": the seller replies; the assistant stays quiet. */
  mode: ChatMode;
  /** The assistant handed over and is waiting for the seller. */
  needsHuman: boolean;
  /** Why the assistant handed over, in plain words. */
  handoverReason?: string;
}

export const CHAT_MODES = ["ai", "human"] as const;
export type ChatMode = (typeof CHAT_MODES)[number];

export const ChatModeInput = z.object({
  mode: z.enum(CHAT_MODES, { error: "Choose who replies" }),
});
export type ChatModeInput = z.infer<typeof ChatModeInput>;

export type MediaKind = "image" | "video" | "audio" | "document" | "sticker";

export interface MessageMedia {
  kind: MediaKind;
  /** "pending" while we fetch it from WhatsApp. */
  state: "pending" | "ready" | "failed" | "too_large";
  /** Short-lived link to view or play it, when ready. */
  url?: string;
  mimeType?: string;
  filename?: string;
}

/** Buttons or a tap-to-open list that the assistant sent with a message (WhatsApp interactive message). */
export interface MessageInteractive {
  buttons?: string[];
  list?: { button: string; rows: { title: string; description?: string }[] };
}

export interface MessageView {
  id: string;
  direction: MessageDirection;
  /** "text", or the WhatsApp type for anything else (image, audio, ...). */
  type: string;
  text: string;
  at: string;
  status: MessageStatus;
  /** Why an outgoing message failed, in plain words. */
  error?: string;
  /** Who sent an outgoing message: the assistant or the seller. */
  by?: "ai" | "seller";
  media?: MessageMedia;
  interactive?: MessageInteractive;
}
