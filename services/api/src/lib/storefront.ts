import { formatRand, type MessageInteractive } from "@wacommerce/shared";
import type { CartLine } from "./chats";
import type { Item } from "./db";

/**
 * The shop inside WhatsApp: menu list, product cards with "Add to cart", option picker and cart.
 * Builds WhatsApp interactive messages within Meta's limits:
 *  list: 1 button label (20), up to 10 rows in total, row title 24, row description 72, body 4096
 *  reply buttons: up to 3, title 20 (unique), body 1024, header image by link
 * Prices always come from the catalogue, never from the AI or the stored cart.
 */

export interface ProductItem extends Item {
  SK: string;
  name: string;
  description?: string;
  priceCents: number;
  variants?: { name: string; priceCents?: number }[];
  stock?: number | null;
  imageKeys?: string[];
  active?: boolean;
}
export type Catalogue = Map<string, ProductItem>;

/** A message ready to send: Meta's interactive object, the text we store, and what the dashboard shows. */
export interface Outgoing {
  text: string;
  interactive: Record<string, unknown>;
  view: MessageInteractive;
  /** Product photo used as the header, stored so the dashboard can show it. */
  imageKey?: string;
}

/* ---------- Tap ids (sent with buttons and rows, returned when the customer taps) ---------- */

export type Tap =
  | { kind: "menu"; page: number }
  | { kind: "product"; productId: string }
  | { kind: "add"; productId: string; variant?: number }
  | { kind: "cart" }
  | { kind: "checkout" }
  | { kind: "clear" };

const ID_RE = "[A-Za-z0-9_-]{1,64}";
const TAP_PATTERNS: [RegExp, (m: RegExpMatchArray) => Tap][] = [
  [/^menu:(\d{1,3})$/, (m) => ({ kind: "menu", page: Number(m[1]) })],
  [new RegExp(`^p:(${ID_RE})$`), (m) => ({ kind: "product", productId: m[1] })],
  [new RegExp(`^add:(${ID_RE})(?::(\\d{1,2}))?$`), (m) => ({ kind: "add", productId: m[1], variant: m[2] == null ? undefined : Number(m[2]) })],
  [/^cart$/, () => ({ kind: "cart" })],
  [/^checkout$/, () => ({ kind: "checkout" })],
  [/^clear$/, () => ({ kind: "clear" })],
];

/** Our own button and row ids only; anything else (or a forged id) is not a tap. */
export function parseTap(id: string | undefined): Tap | null {
  if (!id) return null;
  for (const [re, make] of TAP_PATTERNS) {
    const m = id.match(re);
    if (m) return make(m);
  }
  return null;
}

const ids = {
  menu: (page: number) => `menu:${page}`,
  product: (id: string) => `p:${id}`,
  add: (id: string, variant?: number) => (variant == null ? `add:${id}` : `add:${id}:${variant}`),
};

/* ---------- Helpers ---------- */

const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
const button = (id: string, title: string) => ({ type: "reply", reply: { id, title: cut(title, 20) } });
const soldOut = (p: ProductItem) => p.stock === 0;

export const MAX_QUANTITY = 99;
const MAX_LINES = 20;
/** Rows per menu page; the 10th row is "More items" when there are more. */
const MENU_PAGE = 9;

export function lineName(p: ProductItem, variant?: number): string {
  const v = variant == null ? undefined : p.variants?.[variant];
  return v ? `${p.name} (${v.name})` : p.name;
}
export function unitPrice(p: ProductItem, variant?: number): number {
  const v = variant == null ? undefined : p.variants?.[variant];
  return v?.priceCents ?? p.priceCents;
}

/** Product card caption, built from the catalogue. */
export function caption(p: ProductItem): string {
  const lines = [`*${p.name}*`, formatRand(p.priceCents)];
  if (p.variants?.length) lines.push(`Options: ${p.variants.map((v) => v.name).join(", ")}`);
  if (p.description) lines.push(p.description);
  if (soldOut(p)) lines.push("Sold out at the moment");
  return cut(lines.join("\n"), 1024);
}

/* ---------- Messages ---------- */

/** The menu as a tap-to-open list, 9 products a page plus "More items". Null when nothing is for sale. */
export function menuMessage(catalogue: Catalogue, page: number, body: string): Outgoing | null {
  const all = [...catalogue];
  if (all.length === 0) return null;
  const pages = all.length <= 10 ? 1 : Math.ceil(all.length / MENU_PAGE);
  const p = page < pages ? page : 0;
  const shown = pages === 1 ? all : all.slice(p * MENU_PAGE, (p + 1) * MENU_PAGE);
  const rows = shown.map(([id, prod]) => ({
    id: ids.product(id),
    title: cut(prod.name, 24),
    description: cut(soldOut(prod) ? `${formatRand(prod.priceCents)} · Sold out` : [formatRand(prod.priceCents), prod.description].filter(Boolean).join(" · "), 72),
  }));
  if (pages > 1 && p < pages - 1) rows.push({ id: ids.menu(p + 1), title: "More items", description: `See page ${p + 2} of ${pages}` });

  const text = cut(body, 4096);
  const label = pages > 1 ? `Menu (${p + 1} of ${pages})` : "Menu";
  return {
    text,
    interactive: { type: "list", body: { text }, action: { button: "View menu", sections: [{ title: label, rows }] } },
    view: { list: { button: "View menu", rows: rows.map(({ title, description }) => ({ title, description })) } },
  };
}

/** One product: photo (if any), name, price, description, and Add to cart. */
export function productMessage(productId: string, p: ProductItem, imageLink?: string): Outgoing {
  const text = caption(p);
  const buttons = soldOut(p)
    ? [button("cart", "View cart"), button(ids.menu(0), "Menu")]
    : [button(ids.add(productId), "Add to cart"), button("cart", "View cart"), button(ids.menu(0), "Menu")];
  const imageKey = imageLink ? p.imageKeys?.[0] : undefined;
  return {
    text,
    interactive: {
      type: "button",
      ...(imageLink ? { header: { type: "image", image: { link: imageLink } } } : {}),
      body: { text },
      action: { buttons },
    },
    view: { buttons: buttons.map((b) => b.reply.title) },
    imageKey,
  };
}

/** Which option (size, colour...) to add. */
export function optionsMessage(productId: string, p: ProductItem): Outgoing {
  const rows = (p.variants ?? []).slice(0, 10).map((v, i) => ({
    id: ids.add(productId, i),
    title: cut(v.name, 24),
    description: formatRand(v.priceCents ?? p.priceCents),
  }));
  const text = `Which ${p.name} would you like?`;
  return {
    text,
    interactive: { type: "list", body: { text: cut(text, 4096) }, action: { button: "Choose option", sections: [{ title: "Options", rows }] } },
    view: { list: { button: "Choose option", rows: rows.map(({ title, description }) => ({ title, description })) } },
  };
}

/* ---------- Cart ---------- */

export interface PricedLine {
  productId: string;
  variant?: number;
  name: string;
  quantity: number;
  unitCents: number;
  totalCents: number;
}

/** Cart lines priced from the current catalogue; items no longer for sale drop out. */
export function priceCart(cart: CartLine[] | undefined, catalogue: Catalogue): { lines: PricedLine[]; totalCents: number } {
  const lines: PricedLine[] = [];
  for (const l of cart ?? []) {
    const p = catalogue.get(l.productId);
    if (!p || l.quantity < 1) continue;
    if (l.variant != null && !p.variants?.[l.variant]) continue;
    const unitCents = unitPrice(p, l.variant);
    lines.push({ productId: l.productId, variant: l.variant, name: lineName(p, l.variant), quantity: l.quantity, unitCents, totalCents: unitCents * l.quantity });
  }
  return { lines, totalCents: lines.reduce((sum, l) => sum + l.totalCents, 0) };
}

/**
 * Set a line's quantity (0 removes it), within stock and our limits.
 * `note` explains anything we could not do, for the customer.
 */
export function setQuantity(
  cart: CartLine[] | undefined,
  catalogue: Catalogue,
  productId: string,
  variant: number | undefined,
  quantity: number,
): { cart: CartLine[]; note?: string } {
  const p = catalogue.get(productId);
  const lines = (cart ?? []).filter((l) => catalogue.has(l.productId));
  if (!p) return { cart: lines, note: "Sorry, that item is no longer available." };
  const same = (l: CartLine) => l.productId === productId && (l.variant ?? null) === (variant ?? null);
  const rest = lines.filter((l) => !same(l));
  if (quantity <= 0) return { cart: rest };
  if (soldOut(p)) return { cart: rest, note: `Sorry, ${p.name} is sold out at the moment.` };
  if (!lines.some(same) && rest.length >= MAX_LINES) return { cart: lines, note: "Your cart is full. Check out first, then start a new order." };

  let q = Math.min(Math.floor(quantity), MAX_QUANTITY);
  let note: string | undefined;
  if (p.stock != null && q > p.stock) {
    q = p.stock;
    note = `We only have ${p.stock} ${lineName(p, variant)} left, so your cart has ${q}.`;
  }
  const updated = lines.map((l) => (same(l) ? { ...l, quantity: q } : l));
  return { cart: lines.some(same) ? updated : [...lines, { productId, ...(variant != null ? { variant } : {}), quantity: q }], note };
}

export function addOne(cart: CartLine[] | undefined, catalogue: Catalogue, productId: string, variant?: number) {
  const current = cart?.find((l) => l.productId === productId && (l.variant ?? null) === (variant ?? null))?.quantity ?? 0;
  return setQuantity(cart, catalogue, productId, variant, current + 1);
}

const cartLinesText = (lines: PricedLine[]) => lines.map((l) => `${l.quantity} × ${l.name}: ${formatRand(l.totalCents)}`).join("\n");

/** The cart with Checkout / Add more / Clear cart, or a nudge to the menu when empty. */
export function cartMessage(cart: CartLine[] | undefined, catalogue: Catalogue, note?: string): Outgoing {
  const { lines, totalCents } = priceCart(cart, catalogue);
  if (lines.length === 0) {
    const text = cut([note, "Your cart is empty. Tap Menu to see what we have."].filter(Boolean).join("\n\n"), 1024);
    const buttons = [button(ids.menu(0), "Menu")];
    return { text, interactive: { type: "button", body: { text }, action: { buttons } }, view: { buttons: ["Menu"] } };
  }
  const text = cut([note, `*Your cart*\n${cartLinesText(lines)}\n\n*Total: ${formatRand(totalCents)}*`].filter(Boolean).join("\n\n"), 1024);
  const buttons = [button("checkout", "Checkout"), button(ids.menu(0), "Add more"), button("clear", "Clear cart")];
  return { text, interactive: { type: "button", body: { text }, action: { buttons } }, view: { buttons: buttons.map((b) => b.reply.title) } };
}

/** For the customer at checkout, and for the seller's handover note. */
export function orderTexts(lines: PricedLine[], totalCents: number) {
  return {
    customer: `Thank you! Here is your order:\n${cartLinesText(lines)}\n\n*Total: ${formatRand(totalCents)}*\n\nThe owner will confirm delivery and payment with you shortly.`,
    seller: cut(`Order to confirm: ${lines.map((l) => `${l.quantity}× ${l.name}`).join(", ")}. Total ${formatRand(totalCents)}`, 300),
  };
}

/** Cart for the AI: names and quantities, so it can change them. */
export function cartForAi(cart: CartLine[] | undefined, catalogue: Catalogue) {
  return priceCart(cart, catalogue).lines.map((l) => {
    const p = catalogue.get(l.productId)!;
    return { productId: l.productId, option: l.variant != null ? p.variants?.[l.variant]?.name : undefined, name: p.name, quantity: l.quantity };
  });
}

/** Match the AI's option name to a variant index (case-insensitive). */
export function variantIndex(p: ProductItem, option: string | undefined): number | undefined | "unknown" {
  if (!p.variants?.length) return undefined;
  if (!option) return "unknown";
  const i = p.variants.findIndex((v) => v.name.trim().toLowerCase() === option.trim().toLowerCase());
  return i < 0 ? "unknown" : i;
}
