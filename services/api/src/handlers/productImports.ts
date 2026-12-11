import { ulid } from "ulid";
import {
  ConfirmImportRequest,
  CreateImportRequest,
  IMPORT_TTL_SECONDS,
  ULID_RE,
  type DraftProduct,
  type ImportView,
} from "@wacommerce/shared";
import { getAuth, type AuthedEvent } from "../lib/auth";
import { SK, getItem, isConditionFailed, nowIso, putItem, updateItem, type Item } from "../lib/db";
import { HttpError, badRequest, conflict, notFound } from "../lib/errors";
import { json, parseBody, withHandler } from "../lib/http";
import { jobs } from "../lib/jobs";
import { isSellerKey, sellerUploadPrefix, storage, viewUrls } from "../lib/s3";
import { foreignImageKeys, toProductView } from "./products";

function importIdFrom(event: AuthedEvent): string {
  const id = event.pathParameters?.importId ?? "";
  if (!ULID_RE.test(id)) throw notFound("Import not found");
  return id;
}

async function loadImport(sellerId: string, importId: string): Promise<Item> {
  const item = await getItem(sellerId, SK.import(importId));
  if (!item) throw notFound("Import not found");
  return item;
}

/** POST /products/imports {sourceKeys[]} */
async function createImport(sellerId: string, event: AuthedEvent) {
  const { sourceKeys } = parseBody(event, CreateImportRequest);

  const fields: Record<string, string> = {};
  const uploadPrefix = sellerUploadPrefix(sellerId);
  await Promise.all(
    sourceKeys.map(async (key, i) => {
      if (!isSellerKey(sellerId, key) || !key.startsWith(uploadPrefix)) {
        fields[`sourceKeys.${i}`] = "This file could not be found. Upload it again.";
      } else if (!(await storage.head(key))) {
        fields[`sourceKeys.${i}`] = "This file did not finish uploading. Upload it again.";
      }
    }),
  );
  if (Object.keys(fields).length) throw badRequest("Some files could not be found", fields);

  const importId = ulid();
  const now = nowIso();
  await putItem(
    sellerId,
    SK.import(importId),
    {
      status: "PENDING",
      sourceKeys,
      draftProducts: [],
      createdAt: now,
      updatedAt: now,
      expiresAt: Math.floor(Date.now() / 1000) + IMPORT_TTL_SECONDS,
    },
    "create",
  );

  try {
    await jobs.startImport({ sellerId, importId });
  } catch (err) {
    await updateItem(sellerId, SK.import(importId), {
      status: "FAILED",
      error: "We could not start reading your files. Please try again.",
      updatedAt: nowIso(),
    });
    throw err;
  }
  return json(202, { importId, status: "PENDING" });
}

/** GET /products/imports/{importId} */
async function getImport(sellerId: string, event: AuthedEvent) {
  const importId = importIdFrom(event);
  const item = await loadImport(sellerId, importId);
  const drafts = (item.draftProducts as DraftProduct[] | undefined) ?? [];
  const view: ImportView = {
    importId,
    status: item.status as ImportView["status"],
    draftProducts: await Promise.all(drafts.map(async (d) => ({ ...d, imageUrls: await viewUrls(d.imageKeys) }))),
    ...(item.error ? { error: String(item.error) } : {}),
    ...(item.confirmedAt ? { confirmedAt: String(item.confirmedAt) } : {}),
  };
  return json(200, view);
}

/** POST /products/imports/{importId}/confirm {products: ProductInput[]} */
async function confirmImport(sellerId: string, event: AuthedEvent) {
  const importId = importIdFrom(event);
  const { products } = parseBody(event, ConfirmImportRequest);

  const bad: Record<string, string> = {};
  products.forEach((p, i) => Object.assign(bad, foreignImageKeys(sellerId, p.imageKeys, `products.${i}.imageKeys`)));
  if (Object.keys(bad).length) throw badRequest("Some photos could not be found", bad);

  const imp = await loadImport(sellerId, importId);
  if (imp.confirmedAt) throw conflict("These products were already saved.");
  if (imp.status !== "DONE") throw new HttpError(409, "IMPORT_NOT_READY", "We are still reading your files.");

  // Mark confirmed first (atomically) so a double tap cannot create the products twice.
  const now = nowIso();
  try {
    await updateItem(
      sellerId,
      SK.import(importId),
      { confirmedAt: now, updatedAt: now },
      { ifMissing: "confirmedAt", ifEquals: { status: "DONE" } },
    );
  } catch (err) {
    if (isConditionFailed(err)) throw conflict("These products were already saved.");
    throw err;
  }

  const saved: Item[] = [];
  for (let i = 0; i < products.length; i += 10) {
    const batch = products.slice(i, i + 10).map((p) => ({
      ...p,
      SK: SK.product(ulid()),
      createdAt: now,
      updatedAt: now,
    }));
    await Promise.all(batch.map(({ SK: sk, ...attrs }) => putItem(sellerId, sk, attrs, "create")));
    saved.push(...batch);
  }
  return json(201, { products: await Promise.all(saved.map(toProductView)) });
}

export const handler = withHandler<AuthedEvent>(async (event) => {
  const { sellerId } = getAuth(event);
  switch (event.routeKey) {
    case "POST /products/imports":
      return createImport(sellerId, event);
    case "GET /products/imports/{importId}":
      return getImport(sellerId, event);
    case "POST /products/imports/{importId}/confirm":
      return confirmImport(sellerId, event);
    default:
      throw notFound();
  }
});
