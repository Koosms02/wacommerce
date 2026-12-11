import { describe, expect, it } from "vitest";
import { Cents, DraftProduct, ProductInput, UploadRequest, YocoKeyInput } from "../src";

describe("money", () => {
  it("rejects floats and negatives", () => {
    expect(Cents.safeParse(1999).success).toBe(true);
    expect(Cents.safeParse(19.99).success).toBe(false);
    expect(Cents.safeParse(-1).success).toBe(false);
  });
});

describe("ProductInput", () => {
  it("applies defaults", () => {
    const p = ProductInput.parse({ name: "Vetkoek", priceCents: 1000 });
    expect(p).toMatchObject({ variants: [], stock: null, imageKeys: [], active: true });
  });
});

describe("DraftProduct", () => {
  it("allows a missing price as null", () => {
    expect(DraftProduct.safeParse({ name: "Mystery item", priceCents: null }).success).toBe(true);
  });
});

describe("UploadRequest", () => {
  it("only allows images and PDFs, max 10 files, max 5 MB each", () => {
    expect(
      UploadRequest.safeParse({
        files: [{ name: "a.exe", contentType: "application/x-msdownload", size: 10 }],
      }).success,
    ).toBe(false);
    expect(
      UploadRequest.safeParse({ files: [{ name: "a.jpg", contentType: "image/jpeg", size: 5 * 1024 * 1024 }] })
        .success,
    ).toBe(true);
    expect(
      UploadRequest.safeParse({ files: [{ name: "a.jpg", contentType: "image/jpeg", size: 5 * 1024 * 1024 + 1 }] })
        .success,
    ).toBe(false);
    const eleven = Array.from({ length: 11 }, (_, i) => ({ name: `${i}.jpg`, contentType: "image/jpeg", size: 100 }));
    expect(UploadRequest.safeParse({ files: eleven }).success).toBe(false);
  });
});

describe("YocoKeyInput", () => {
  it("accepts sk_test_/sk_live_ keys only", () => {
    expect(YocoKeyInput.safeParse({ secretKey: "sk_test_abc123" }).success).toBe(true);
    expect(YocoKeyInput.safeParse({ secretKey: "pk_test_abc123" }).success).toBe(false);
  });
});

describe("messages are plain English", () => {
  it("explains missing and invalid profile fields", async () => {
    const { ProfileInput, zodFieldErrors } = await import("../src");
    const r = ProfileInput.safeParse({ category: "nope", languages: [] });
    expect(r.success).toBe(false);
    if (!r.success) {
      expect(zodFieldErrors(r.error)).toEqual({
        businessName: "Business name is required",
        category: "Choose a category",
        area: "Area is required",
        languages: "Choose at least one language",
      });
    }
  });
});
