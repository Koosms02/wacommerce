import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { handler } from "../src/handlers/products";
import { installFakeDynamo } from "./helpers/fakeDynamo";
import { installFakeStorage } from "./helpers/fakeStorage";
import { body, makeEvent } from "./helpers/events";

let db: ReturnType<typeof installFakeDynamo>;
let s3: ReturnType<typeof installFakeStorage>;
beforeEach(() => {
  db = installFakeDynamo();
  s3 = installFakeStorage();
});
afterEach(() => {
  db.restore();
  s3.restore();
});

const create = (product: unknown, sellerId = "seller-a") =>
  handler(makeEvent("POST /products", { sellerId, body: product }));
const list = (sellerId = "seller-a") => handler(makeEvent("GET /products", { sellerId }));
const update = (productId: string, product: unknown, sellerId = "seller-a") =>
  handler(makeEvent("PUT /products/{productId}", { sellerId, body: product, pathParameters: { productId } }));
const remove = (productId: string, sellerId = "seller-a") =>
  handler(makeEvent("DELETE /products/{productId}", { sellerId, pathParameters: { productId } }));

const vetkoek = { name: "Vetkoek", priceCents: 1000, variants: [{ name: "With mince", priceCents: 2500 }] };

describe("products", () => {
  it("creates and lists products with defaults and view URLs", async () => {
    const photo = "sellers/seller-a/uploads/01J00000000000000000000000-vetkoek.jpg";
    const res = await create({ ...vetkoek, imageKeys: [photo] });
    expect(res.statusCode).toBe(201);
    const { product } = body(res);
    expect(product.productId).toMatch(/^[0-9A-Z]{26}$/);
    expect(product).toMatchObject({ active: true, stock: null, priceCents: 1000 });
    expect(product.imageUrls[0]).toContain("signed=get");
    expect(product).not.toHaveProperty("PK");

    const { products } = body(await list());
    expect(products).toHaveLength(1);
    expect(products[0].name).toBe("Vetkoek");
  });

  it("stores prices as integer cents only", async () => {
    const res = await create({ name: "Cake", priceCents: 199.99 });
    expect(res.statusCode).toBe(400);
    expect(body(res).error.fields).toHaveProperty("priceCents");
  });

  it("updates a product but keeps createdAt", async () => {
    const { product } = body(await create(vetkoek));
    const res = await update(product.productId, { ...vetkoek, priceCents: 1200, stock: 5 });
    expect(res.statusCode).toBe(200);
    expect(body(res).product).toMatchObject({ priceCents: 1200, stock: 5, createdAt: product.createdAt });
  });

  it("delete deactivates and hides the product", async () => {
    const { product } = body(await create(vetkoek));
    expect((await remove(product.productId)).statusCode).toBe(200);
    expect(db.get("SELLER#seller-a", `PRODUCT#${product.productId}`)?.active).toBe(false);
    expect(body(await list()).products).toHaveLength(0);
    expect((await update(product.productId, vetkoek)).statusCode).toBe(404);
    expect((await remove(product.productId)).statusCode).toBe(404);
  });

  it("404s for unknown or malformed ids", async () => {
    expect((await update("01J00000000000000000000000", vetkoek)).statusCode).toBe(404);
    expect((await remove("not-a-ulid")).statusCode).toBe(404);
  });

  it("rejects photos that are not in the seller's folder", async () => {
    for (const key of ["sellers/seller-b/uploads/x.jpg", "sellers/seller-a/../seller-b/x.jpg", "other/x.jpg"]) {
      const res = await create({ ...vetkoek, imageKeys: [key] });
      expect(res.statusCode).toBe(400);
      expect(body(res).error.fields).toHaveProperty(["imageKeys.0"]);
    }
  });
});

describe("product isolation", () => {
  it("seller B cannot list, update or delete seller A's product", async () => {
    const { product } = body(await create(vetkoek, "A"));
    expect(body(await list("B")).products).toHaveLength(0);
    expect((await update(product.productId, { ...vetkoek, name: "Hacked" }, "B")).statusCode).toBe(404);
    expect((await remove(product.productId, "B")).statusCode).toBe(404);
    const stored = db.get("SELLER#A", `PRODUCT#${product.productId}`);
    expect(stored).toMatchObject({ name: "Vetkoek", active: true });
    expect(db.touchedPks.filter((pk) => pk !== "SELLER#A").every((pk) => pk === "SELLER#B")).toBe(true);
  });
});
