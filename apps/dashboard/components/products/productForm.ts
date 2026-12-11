import {
  ProductInput,
  centsToRandInput,
  randToCents,
  zodFieldErrors,
  type DraftProduct,
  type ProductView,
} from "@wacommerce/shared";

/** Editable form state for one product (manual add/edit and AI draft review). */
export interface ProductFormState {
  name: string;
  price: string;
  description: string;
  variants: { name: string; price: string }[];
  trackStock: boolean;
  stock: string;
  photos: { key: string; url: string }[];
}

export const emptyProduct = (): ProductFormState => ({
  name: "",
  price: "",
  description: "",
  variants: [],
  trackStock: false,
  stock: "",
  photos: [],
});

type Source = Partial<Pick<ProductView, "name" | "description" | "variants" | "imageKeys" | "imageUrls">> & {
  priceCents?: number | null;
  stock?: number | null;
} & Partial<Pick<DraftProduct, "variants">>;

export function toFormState(p: Source): ProductFormState {
  const keys = p.imageKeys ?? [];
  return {
    name: p.name ?? "",
    price: typeof p.priceCents === "number" ? centsToRandInput(p.priceCents) : "",
    description: p.description ?? "",
    variants: (p.variants ?? []).map((v) => ({
      name: v.name,
      price: typeof v.priceCents === "number" ? centsToRandInput(v.priceCents) : "",
    })),
    trackStock: typeof p.stock === "number",
    stock: typeof p.stock === "number" ? String(p.stock) : "",
    photos: keys.map((key, i) => ({ key, url: p.imageUrls?.[i] ?? "" })),
  };
}

/**
 * Convert form state to the API's ProductInput, collecting field errors keyed
 * like the API's (`${prefix}priceCents`, `${prefix}variants.0.priceCents`).
 */
export function toProductInput(
  f: ProductFormState,
  prefix = "",
): { input: ProductInput | null; errors: Record<string, string> } {
  const errors: Record<string, string> = {};
  const priceCents = randToCents(f.price);
  if (!f.price.trim()) errors[`${prefix}priceCents`] = "Enter a price, like 49.99";
  else if (priceCents === null) errors[`${prefix}priceCents`] = "Enter a price like 49.99 (numbers only)";

  const variants = f.variants
    .filter((v) => v.name.trim() || v.price.trim())
    .map((v, i) => {
      if (!v.price.trim()) return { name: v.name };
      const cents = randToCents(v.price);
      if (cents === null) errors[`${prefix}variants.${i}.priceCents`] = "Enter a price like 49.99";
      return { name: v.name, priceCents: cents ?? 0 };
    });

  let stock: number | null = null;
  if (f.trackStock) {
    if (!/^\d{1,7}$/.test(f.stock.trim())) errors[`${prefix}stock`] = "Enter how many you have, like 10";
    else stock = Number(f.stock.trim());
  }

  const parsed = ProductInput.safeParse({
    name: f.name,
    description: f.description.trim() || undefined,
    priceCents: priceCents ?? 0,
    variants,
    stock,
    imageKeys: f.photos.map((p) => p.key),
    active: true,
  });
  if (!parsed.success) {
    for (const [k, v] of Object.entries(zodFieldErrors(parsed.error))) {
      if (!(`${prefix}${k}` in errors)) errors[`${prefix}${k}`] = v;
    }
  }
  return { input: parsed.success && Object.keys(errors).length === 0 ? parsed.data : null, errors };
}
