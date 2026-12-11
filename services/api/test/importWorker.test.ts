import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";
import { handler } from "../src/handlers/importProductsWorker";
import { ExtractionError, llm } from "../src/lib/llm";
import { installFakeDynamo } from "./helpers/fakeDynamo";
import { installFakeStorage } from "./helpers/fakeStorage";

let db: ReturnType<typeof installFakeDynamo>;
let s3: ReturnType<typeof installFakeStorage>;
let extract: MockInstance<typeof llm.extractProducts>;
const importId = "01J00000000000000000000001";
const photo = "sellers/A/uploads/01J00000000000000000000000-menu.jpg";
const pdf = "sellers/A/uploads/01J00000000000000000000002-list.pdf";

beforeEach(() => {
  db = installFakeDynamo();
  s3 = installFakeStorage();
  extract = vi.spyOn(llm, "extractProducts");
  vi.spyOn(console, "info").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
  s3.upload(photo, "image/jpeg");
  s3.upload(pdf, "application/pdf");
  db.put({ PK: "SELLER#A", SK: `IMPORT#${importId}`, status: "PENDING", sourceKeys: [photo, pdf], draftProducts: [] });
});
afterEach(() => {
  db.restore();
  s3.restore();
  vi.restoreAllMocks();
});

const item = () => db.get("SELLER#A", `IMPORT#${importId}`)!;

describe("import worker", () => {
  it("extracts drafts and links products to their source photo", async () => {
    extract.mockResolvedValue([
      { name: "Vetkoek", priceCents: 1000, sourceIndex: 0 },
      { name: "Scones", priceCents: null, sourceIndex: 1 },
      { name: "Tea", priceCents: 500, sourceIndex: null },
    ]);
    await handler({ sellerId: "A", importId });
    expect(item().status).toBe("DONE");
    expect(item().draftProducts).toEqual([
      { name: "Vetkoek", priceCents: 1000, imageKeys: [photo] },
      { name: "Scones", priceCents: null }, // from the PDF: no photo
      { name: "Tea", priceCents: 500 },
    ]);
    const files = extract.mock.calls[0][0] as { contentType: string }[];
    expect(files.map((f) => f.contentType)).toEqual(["image/jpeg", "application/pdf"]);
  });

  it("marks FAILED with a friendly message when the AI fails", async () => {
    extract.mockRejectedValue(Object.assign(new Error("429 rate limit sk-secret-xyz"), { name: "RateLimitError" }));
    await handler({ sellerId: "A", importId });
    expect(item().status).toBe("FAILED");
    expect(item().error).toMatch(/add your products manually/);
    const logged = JSON.stringify((console.error as unknown as { mock: { calls: unknown[] } }).mock.calls);
    expect(logged).toContain("RateLimitError");
    expect(logged).not.toContain("sk-secret");
  });

  it("passes through seller-facing extraction errors", async () => {
    extract.mockRejectedValue(new ExtractionError("We could not read these files. Try clearer photos."));
    await handler({ sellerId: "A", importId });
    expect(item()).toMatchObject({ status: "FAILED", error: "We could not read these files. Try clearer photos." });
  });

  it("fails when a file is missing", async () => {
    s3.objects.delete(pdf);
    await handler({ sellerId: "A", importId });
    expect(item()).toMatchObject({ status: "FAILED", error: expect.stringMatching(/missing/) });
    expect(extract).not.toHaveBeenCalled();
  });

  it("ignores duplicate deliveries", async () => {
    db.put({ ...item(), status: "DONE", draftProducts: [{ name: "Kept", priceCents: 1 }] });
    await handler({ sellerId: "A", importId });
    expect(extract).not.toHaveBeenCalled();
    expect(item().draftProducts).toEqual([{ name: "Kept", priceCents: 1 }]);
  });

  it("ignores malformed jobs", async () => {
    await handler({ sellerId: "A#B", importId });
    await handler({ sellerId: "A", importId: "../x" });
    expect(extract).not.toHaveBeenCalled();
    expect(item().status).toBe("PENDING");
  });
});
