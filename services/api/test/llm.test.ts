import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ExtractionError, llm, normaliseExtraction } from "../src/lib/llm";

const create = vi.fn();
beforeEach(() => {
  process.env.OPENAI_MODEL = "test-model";
  llm.setClient({ responses: { create } } as never);
  create.mockReset();
});
afterEach(() => llm.setClient(null));

const files = [
  { index: 0, name: "menu.jpg", contentType: "image/jpeg", bytes: new Uint8Array([1, 2, 3]) },
  { index: 1, name: "list.pdf", contentType: "application/pdf", bytes: new Uint8Array([4, 5]) },
];

describe("llm.extractProducts", () => {
  it("sends images and PDFs with a strict JSON schema and the model from env", async () => {
    create.mockResolvedValue({
      output_text: JSON.stringify({
        products: [{ name: "Vetkoek", description: null, priceCents: 1000, variants: [], stock: null, sourceIndex: 1 }],
      }),
    });
    const out = await llm.extractProducts(files);
    expect(out).toEqual([{ name: "Vetkoek", priceCents: 1000, variants: [], stock: null, sourceIndex: 0 }]);

    const req = create.mock.calls[0][0];
    expect(req.model).toBe("test-model");
    expect(req.text.format).toMatchObject({ type: "json_schema", strict: true });
    expect(req.instructions).toMatch(/Never invent or estimate a price/);
    const content = req.input[0].content;
    expect(content.find((c: { type: string }) => c.type === "input_image").image_url).toBe("data:image/jpeg;base64,AQID");
    expect(content.find((c: { type: string }) => c.type === "input_file")).toMatchObject({
      filename: "list.pdf",
      file_data: "data:application/pdf;base64,BAU=",
    });
  });

  it("requires OPENAI_MODEL (never a hardcoded model)", async () => {
    delete process.env.OPENAI_MODEL;
    await expect(llm.extractProducts(files)).rejects.toThrow(/OPENAI_MODEL/);
  });

  it("raises a friendly error on unreadable output", async () => {
    create.mockResolvedValue({ output_text: "" });
    await expect(llm.extractProducts(files)).rejects.toBeInstanceOf(ExtractionError);
    create.mockResolvedValue({ output_text: "not json" });
    await expect(llm.extractProducts(files)).rejects.toBeInstanceOf(ExtractionError);
  });
});

describe("normaliseExtraction", () => {
  it("keeps null prices, drops floats/negatives and bad rows", () => {
    const out = normaliseExtraction(
      {
        products: [
          { name: "A", priceCents: null, variants: [{ name: "Big", priceCents: 12.5 }], stock: -1, sourceIndex: 9 },
          { name: "", priceCents: 100 },
          { name: "B", priceCents: 45.5, description: "  " },
          { nope: true },
        ],
      },
      2,
    );
    expect(out).toEqual([
      { name: "A", priceCents: null, variants: [{ name: "Big" }], stock: null, sourceIndex: null },
      { name: "B", priceCents: null, variants: [], stock: null, sourceIndex: null },
    ]);
  });

  it("handles garbage", () => {
    expect(normaliseExtraction(null, 1)).toEqual([]);
    expect(normaliseExtraction({ products: "x" }, 1)).toEqual([]);
  });
});
