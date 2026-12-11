import { ulid } from "ulid";
import { ProductInput, ULID_RE, type ProductView } from "@wacommerce/shared";
import { getAuth, type AuthedEvent } from "../lib/auth";
import { SK, getItem, nowIso, putItem, queryItems, stripKeys, updateItem, type Item } from "../lib/db";
import { badRequest, notFound } from "../lib/errors";
import { json, parseBody, withHandler } from "../lib/http";
import { isSellerKey, viewUrls } from "../lib/s3";

const PRODUCT_PREFIX = "PRODUCT#";

/** A product's photos must be this seller's own files. Returns field errors, if any. */
export function foreignImageKeys(sellerId: string, keys: string[], fieldPrefix = "imageKeys") {
  const fields: Record<string, string> = {};
  keys.forEach((k, i) => {
    if (!isSellerKey(sellerId, k)) fields[`${fieldPrefix}.${i}`] = "This photo could not be found. Upload it again.";
  });
  return fields;
}

export async function toProductView(item: Item): Promise<ProductView> {
  const { SK: sk } = item as { SK: string };
  const data = stripKeys(item) as Omit<ProductView, "productId" | "imageUrls">;
  return {
    ...data,
    productId: sk.slice(PRODUCT_PREFIX.length),
    imageUrls: await viewUrls(data.imageKeys),
  };
}

function productIdFrom(event: AuthedEvent): string {
  const id = event.pathParameters?.productId ?? "";
  if (!ULID_RE.test(id)) throw notFound("Product not found");
  return id;
}

/** Loads a product that exists and is not deleted, or throws 404. */
async function loadActive(sellerId: string, productId: string): Promise<Item> {
  const item = await getItem(sellerId, SK.product(productId));
  if (!item || item.active === false) throw notFound("Product not found");
  return item;
}

export const handler = withHandler<AuthedEvent>(async (event) => {
  const { sellerId } = getAuth(event);

  switch (event.routeKey) {
    case "GET /products": {
      const items = await queryItems(sellerId, PRODUCT_PREFIX);
      const active = items
        .filter((i) => i.active !== false)
        .sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)));
      return json(200, { products: await Promise.all(active.map(toProductView)) });
    }

    case "POST /products": {
      const input = parseBody(event, ProductInput);
      const bad = foreignImageKeys(sellerId, input.imageKeys);
      if (Object.keys(bad).length) throw badRequest("Some photos could not be found", bad);
      const now = nowIso();
      const productId = ulid();
      const item = { ...input, createdAt: now, updatedAt: now };
      await putItem(sellerId, SK.product(productId), item, "create");
      return json(201, { product: await toProductView({ ...item, SK: SK.product(productId) }) });
    }

    case "PUT /products/{productId}": {
      const productId = productIdFrom(event);
      const input = parseBody(event, ProductInput);
      const bad = foreignImageKeys(sellerId, input.imageKeys);
      if (Object.keys(bad).length) throw badRequest("Some photos could not be found", bad);
      const existing = await loadActive(sellerId, productId);
      const item = { ...input, createdAt: existing.createdAt, updatedAt: nowIso() };
      await putItem(sellerId, SK.product(productId), item, "replace");
      return json(200, { product: await toProductView({ ...item, SK: SK.product(productId) }) });
    }

    case "DELETE /products/{productId}": {
      const productId = productIdFrom(event);
      await loadActive(sellerId, productId);
      // Delete = deactivate, so past orders can still refer to the product later.
      await updateItem(sellerId, SK.product(productId), { active: false, updatedAt: nowIso() });
      return json(200, { productId, active: false });
    }

    default:
      throw notFound();
  }
});
