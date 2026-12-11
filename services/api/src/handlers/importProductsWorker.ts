import { MAX_UPLOAD_BYTES, ULID_RE, UPLOAD_CONTENT_TYPES, type DraftProduct } from "@wacommerce/shared";
import { SELLER_ID_RE } from "../lib/auth";
import { SK, getItem, isConditionFailed, nowIso, updateItem } from "../lib/db";
import type { ImportJob } from "../lib/jobs";
import { ExtractionError, llm, type SourceFile } from "../lib/llm";
import { isSellerKey, storage } from "../lib/s3";

const GENERIC_FAILURE = "We could not read your files. Please try again, or add your products manually.";

function log(level: "info" | "error", msg: string, extra: Record<string, unknown> = {}) {
  // Structured, and never includes file contents, keys or secrets.
  console[level](JSON.stringify({ level, msg, ...extra }));
}

/**
 * Import worker (invoked asynchronously by POST /products/imports, timeout 120 s).
 * Loads the seller's uploaded files, asks the AI for products and stores drafts.
 */
export async function handler(job: ImportJob): Promise<void> {
  const { sellerId, importId } = job ?? ({} as ImportJob);
  if (typeof sellerId !== "string" || !SELLER_ID_RE.test(sellerId) || typeof importId !== "string" || !ULID_RE.test(importId)) {
    log("error", "invalid job payload");
    return;
  }
  const sk = SK.import(importId);

  // Claim the job; if it is not PENDING (duplicate delivery), do nothing.
  try {
    await updateItem(sellerId, sk, { status: "PROCESSING", updatedAt: nowIso() }, { ifEquals: { status: "PENDING" } });
  } catch (err) {
    if (isConditionFailed(err)) {
      log("info", "import already claimed", { importId });
      return;
    }
    throw err;
  }

  const started = Date.now();
  try {
    const imp = await getItem(sellerId, sk);
    const keys = (imp?.sourceKeys as string[] | undefined) ?? [];
    if (keys.length === 0 || keys.some((k) => !isSellerKey(sellerId, k))) throw new ExtractionError(GENERIC_FAILURE);

    const files: SourceFile[] = await Promise.all(
      keys.map(async (key, index) => {
        const head = await storage.head(key);
        if (!head) throw new ExtractionError("One of your files is missing. Please upload it again.");
        if (head.size > MAX_UPLOAD_BYTES) throw new ExtractionError("One of your files is larger than 5 MB.");
        if (!(UPLOAD_CONTENT_TYPES as readonly string[]).includes(head.contentType)) {
          throw new ExtractionError("Only photos (JPG, PNG, WebP) and PDFs can be read.");
        }
        return { index, name: key.split("/").pop() ?? "file", contentType: head.contentType, bytes: await storage.getBytes(key) };
      }),
    );

    const extracted = await llm.extractProducts(files);
    const drafts: DraftProduct[] = extracted.map(({ sourceIndex, ...draft }) => {
      const source = sourceIndex === null ? undefined : files[sourceIndex];
      return source && source.contentType.startsWith("image/") ? { ...draft, imageKeys: [keys[source.index]] } : draft;
    });

    await updateItem(sellerId, sk, { status: "DONE", draftProducts: drafts, updatedAt: nowIso() });
    log("info", "import done", { importId, files: files.length, products: drafts.length, ms: Date.now() - started });
  } catch (err) {
    const name = err instanceof Error ? err.name : "Unknown";
    log("error", "import failed", { importId, error: name, ms: Date.now() - started });
    await updateItem(sellerId, sk, {
      status: "FAILED",
      error: err instanceof ExtractionError ? err.message : GENERIC_FAILURE,
      updatedAt: nowIso(),
    });
  }
}
