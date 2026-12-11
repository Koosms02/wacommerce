import OpenAI from "openai";
import { DraftProduct, MAX_IMPORT_PRODUCTS } from "@wacommerce/shared";
import { secrets } from "./ssm";

/**
 * Provider-neutral AI functions. Handlers call `llm.extractProducts`, never a
 * provider SDK, so the provider can be swapped (for example to Bedrock).
 */

export interface SourceFile {
  /** Position in the list, used to link products back to the photo they came from. */
  index: number;
  name: string;
  contentType: string;
  bytes: Uint8Array;
}

export interface ExtractedProduct extends DraftProduct {
  /** Index of the source file this product was found in, if known. */
  sourceIndex: number | null;
}

/** Raised for problems the seller can act on; the message is safe to show. */
export class ExtractionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ExtractionError";
  }
}

const INSTRUCTIONS = `You read product photos, price lists and catalogues for a small South African shop and list the products for sale.

Rules:
- One entry per distinct product. Sizes, colours or flavours of the same product are variants, not separate products.
- Prices are in South African rand (R). Convert to integer cents: R45 -> 4500, R45,50 or R45.50 -> 4550, R1 250 -> 125000.
- Never invent or estimate a price. If no price is clearly shown for a product, set priceCents to null.
- If a variant has its own price, set the variant's priceCents; otherwise null. The product priceCents is the base or lowest price.
- name: short, as a customer would say it. Keep the shop's wording and language. Fix only obvious typos.
- description: one short sentence if the source gives details (size, ingredients, material), else null.
- stock: only if a quantity in stock is clearly stated, else null.
- sourceIndex: the number of the file (as labelled "File N") where you found the product, else null.
- Ignore things that are not products for sale (shop name, phone numbers, delivery notes).
- If you find no products, return an empty list.`;

/** Strict JSON schema for structured outputs. Mirrors the zod DraftProduct schema. */
const RESPONSE_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["products"],
  properties: {
    products: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["name", "description", "priceCents", "variants", "stock", "sourceIndex"],
        properties: {
          name: { type: "string" },
          description: { type: ["string", "null"] },
          priceCents: { type: ["integer", "null"] },
          variants: {
            type: "array",
            items: {
              type: "object",
              additionalProperties: false,
              required: ["name", "priceCents"],
              properties: {
                name: { type: "string" },
                priceCents: { type: ["integer", "null"] },
              },
            },
          },
          stock: { type: ["integer", "null"] },
          sourceIndex: { type: ["integer", "null"] },
        },
      },
    },
  },
} as const;

/** Lazily created client; tests replace `llm.client`. */
let client: Pick<OpenAI, "responses"> | null = null;

async function getClient(): Promise<Pick<OpenAI, "responses">> {
  if (client) return client;
  const param = process.env.OPENAI_KEY_PARAM;
  if (!param) throw new Error("OPENAI_KEY_PARAM is not set");
  const apiKey = await secrets.get(param);
  client = new OpenAI({ apiKey, timeout: 100_000, maxRetries: 1 });
  return client;
}

function model(): string {
  const m = process.env.OPENAI_MODEL;
  if (!m) throw new Error("OPENAI_MODEL is not set");
  return m;
}

function toBase64(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString("base64");
}

type RawProduct = {
  name?: unknown;
  description?: unknown;
  priceCents?: unknown;
  variants?: unknown;
  stock?: unknown;
  sourceIndex?: unknown;
};

/** Validate the model output with zod and drop anything malformed. */
export function normaliseExtraction(raw: unknown, fileCount: number): ExtractedProduct[] {
  const list = (raw as { products?: unknown })?.products;
  if (!Array.isArray(list)) return [];
  const out: ExtractedProduct[] = [];
  for (const item of list.slice(0, MAX_IMPORT_PRODUCTS) as RawProduct[]) {
    const variants = Array.isArray(item.variants)
      ? (item.variants as { name?: unknown; priceCents?: unknown }[])
          .filter((v) => typeof v?.name === "string" && v.name.trim())
          .map((v) => ({
            name: String(v.name),
            ...(Number.isInteger(v.priceCents) && (v.priceCents as number) >= 0 ? { priceCents: v.priceCents as number } : {}),
          }))
      : [];
    const parsed = DraftProduct.safeParse({
      name: item.name,
      description: typeof item.description === "string" && item.description.trim() ? item.description : undefined,
      priceCents: Number.isInteger(item.priceCents) && (item.priceCents as number) >= 0 ? item.priceCents : null,
      variants,
      stock: Number.isInteger(item.stock) && (item.stock as number) >= 0 ? item.stock : null,
    });
    if (!parsed.success) continue;
    const idx = item.sourceIndex;
    const sourceIndex = Number.isInteger(idx) && (idx as number) >= 1 && (idx as number) <= fileCount ? (idx as number) - 1 : null;
    out.push({ ...parsed.data, sourceIndex });
  }
  return out;
}

export const llm = {
  /** For tests: inject a fake client. */
  setClient(c: Pick<OpenAI, "responses"> | null) {
    client = c;
  },

  /**
   * Read products from photos and PDFs. Prices come back as integer cents;
   * a price that is not shown is null (never invented).
   */
  async extractProducts(files: SourceFile[]): Promise<ExtractedProduct[]> {
    if (files.length === 0) return [];
    const c = await getClient();

    const content: OpenAI.Responses.ResponseInputContent[] = [
      { type: "input_text", text: `There are ${files.length} file(s). List the products for sale.` },
    ];
    files.forEach((f, i) => {
      content.push({ type: "input_text", text: `File ${i + 1}: ${f.name}` });
      if (f.contentType === "application/pdf") {
        content.push({
          type: "input_file",
          filename: f.name,
          file_data: `data:application/pdf;base64,${toBase64(f.bytes)}`,
        });
      } else {
        content.push({
          type: "input_image",
          detail: "high",
          image_url: `data:${f.contentType};base64,${toBase64(f.bytes)}`,
        });
      }
    });

    const response = await c.responses.create({
      model: model(),
      instructions: INSTRUCTIONS,
      input: [{ role: "user", content }],
      text: {
        format: { type: "json_schema", name: "product_list", schema: RESPONSE_SCHEMA, strict: true },
      },
    });

    const text = response.output_text;
    if (!text) throw new ExtractionError("We could not read these files. Try clearer photos.");
    let raw: unknown;
    try {
      raw = JSON.parse(text);
    } catch {
      throw new ExtractionError("We could not read these files. Try clearer photos.");
    }
    return normaliseExtraction(raw, files.length);
  },
};
