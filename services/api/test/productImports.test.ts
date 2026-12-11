import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";
import { handler } from "../src/handlers/productImports";
import { jobs } from "../src/lib/jobs";
import { installFakeDynamo } from "./helpers/fakeDynamo";
import { installFakeStorage } from "./helpers/fakeStorage";
import { body, makeEvent } from "./helpers/events";

let db: ReturnType<typeof installFakeDynamo>;
let s3: ReturnType<typeof installFakeStorage>;
let startImport: MockInstance<typeof jobs.startImport>;
beforeEach(() => {
  db = installFakeDynamo();
  s3 = installFakeStorage();
  startImport = vi.spyOn(jobs, "startImport").mockResolvedValue();
});
afterEach(() => {
  db.restore();
  s3.restore();
  startImport.mockRestore();
});

const keyA = "sellers/A/uploads/01J00000000000000000000000-menu.jpg";

const createImport = (sourceKeys: string[], sellerId = "A") =>
  handler(makeEvent("POST /products/imports", { sellerId, body: { sourceKeys } }));
const getImport = (importId: string, sellerId = "A") =>
  handler(makeEvent("GET /products/imports/{importId}", { sellerId, pathParameters: { importId } }));
const confirm = (importId: string, products: unknown[], sellerId = "A") =>
  handler(
    makeEvent("POST /products/imports/{importId}/confirm", { sellerId, body: { products }, pathParameters: { importId } }),
  );

/** Pretend the worker finished. */
function finish(importId: string, draftProducts: unknown[], sellerId = "A") {
  const item = db.get(`SELLER#${sellerId}`, `IMPORT#${importId}`)!;
  db.put({ ...item, status: "DONE", draftProducts });
}

describe("POST /products/imports", () => {
  it("creates a PENDING import with a 7-day TTL and starts the worker", async () => {
    s3.upload(keyA);
    const res = await createImport([keyA]);
    expect(res.statusCode).toBe(202);
    const { importId } = body(res);
    const item = db.get("SELLER#A", `IMPORT#${importId}`)!;
    expect(item).toMatchObject({ status: "PENDING", sourceKeys: [keyA], draftProducts: [] });
    const ttl = (item.expiresAt as number) - Date.now() / 1000;
    expect(ttl).toBeGreaterThan(7 * 86400 - 60);
    expect(ttl).toBeLessThanOrEqual(7 * 86400);
    expect(startImport).toHaveBeenCalledWith({ sellerId: "A", importId });
  });

  it("rejects another seller's files and path tricks", async () => {
    for (const key of [
      "sellers/B/uploads/01J00000000000000000000000-menu.jpg",
      "sellers/A/uploads/../../B/uploads/x.jpg",
      "sellers/A/other/x.jpg",
    ]) {
      const res = await createImport([key]);
      expect(res.statusCode).toBe(400);
      expect(body(res).error.fields).toHaveProperty(["sourceKeys.0"]);
    }
    expect(startImport).not.toHaveBeenCalled();
  });

  it("rejects files that were never uploaded", async () => {
    const res = await createImport([keyA]);
    expect(res.statusCode).toBe(400);
    expect(body(res).error.fields["sourceKeys.0"]).toMatch(/did not finish uploading/);
  });

  it("marks the import FAILED if the worker cannot be started", async () => {
    s3.upload(keyA);
    startImport.mockRejectedValueOnce(new Error("throttled"));
    vi.spyOn(console, "error").mockImplementation(() => {});
    const res = await createImport([keyA]);
    expect(res.statusCode).toBe(500);
    const item = [...db.store.values()].find((i) => String(i.SK).startsWith("IMPORT#"))!;
    expect(item.status).toBe("FAILED");
  });
});

describe("GET /products/imports/{importId}", () => {
  it("returns status and drafts with view URLs", async () => {
    s3.upload(keyA);
    const { importId } = body(await createImport([keyA]));
    expect(body(await getImport(importId))).toMatchObject({ importId, status: "PENDING", draftProducts: [] });

    finish(importId, [{ name: "Vetkoek", priceCents: null, imageKeys: [keyA] }]);
    const view = body(await getImport(importId));
    expect(view.status).toBe("DONE");
    expect(view.draftProducts[0]).toMatchObject({ name: "Vetkoek", priceCents: null });
    expect(view.draftProducts[0].imageUrls[0]).toContain("signed=get");
  });

  it("is invisible to other sellers", async () => {
    s3.upload(keyA);
    const { importId } = body(await createImport([keyA]));
    expect((await getImport(importId, "B")).statusCode).toBe(404);
  });
});

describe("POST /products/imports/{importId}/confirm", () => {
  async function doneImport() {
    s3.upload(keyA);
    const { importId } = body(await createImport([keyA]));
    finish(importId, [{ name: "Vetkoek", priceCents: 1000 }]);
    return importId;
  }

  it("saves the edited products", async () => {
    const importId = await doneImport();
    const res = await confirm(importId, [
      { name: "Vetkoek", priceCents: 1000, imageKeys: [keyA] },
      { name: "Magwinya", priceCents: 800 },
    ]);
    expect(res.statusCode).toBe(201);
    expect(body(res).products).toHaveLength(2);
    const products = [...db.store.values()].filter((i) => String(i.SK).startsWith("PRODUCT#"));
    expect(products.map((p) => p.name).sort()).toEqual(["Magwinya", "Vetkoek"]);
    expect(products.every((p) => p.PK === "SELLER#A" && p.active === true)).toBe(true);
    expect(db.get("SELLER#A", `IMPORT#${importId}`)?.confirmedAt).toBeTypeOf("string");
  });

  it("returns field errors for rows without a price", async () => {
    const importId = await doneImport();
    const res = await confirm(importId, [{ name: "Vetkoek", priceCents: 1000 }, { name: "Mystery", priceCents: null }]);
    expect(res.statusCode).toBe(400);
    expect(body(res).error.fields).toHaveProperty(["products.1.priceCents"]);
  });

  it("cannot be confirmed twice", async () => {
    const importId = await doneImport();
    expect((await confirm(importId, [{ name: "Vetkoek", priceCents: 1000 }])).statusCode).toBe(201);
    expect((await confirm(importId, [{ name: "Vetkoek", priceCents: 1000 }])).statusCode).toBe(409);
    const products = [...db.store.values()].filter((i) => String(i.SK).startsWith("PRODUCT#"));
    expect(products).toHaveLength(1);
  });

  it("cannot be confirmed before the worker is done", async () => {
    s3.upload(keyA);
    const { importId } = body(await createImport([keyA]));
    const res = await confirm(importId, [{ name: "Vetkoek", priceCents: 1000 }]);
    expect(res.statusCode).toBe(409);
    expect(body(res).error.code).toBe("IMPORT_NOT_READY");
  });

  it("seller B cannot confirm A's import or attach A's photos", async () => {
    const importId = await doneImport();
    expect((await confirm(importId, [{ name: "X", priceCents: 1 }], "B")).statusCode).toBe(404);
    const res = await confirm(importId, [{ name: "X", priceCents: 1, imageKeys: ["sellers/B/uploads/x.jpg"] }]);
    expect(res.statusCode).toBe(400);
  });
});
