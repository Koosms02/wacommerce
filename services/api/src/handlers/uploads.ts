import { ulid } from "ulid";
import { UploadRequest } from "@wacommerce/shared";
import { getAuth, type AuthedEvent } from "../lib/auth";
import { notFound } from "../lib/errors";
import { json, parseBody, withHandler } from "../lib/http";
import { sellerUploadPrefix, storage } from "../lib/s3";

/** Keep file names readable in S3 but safe: lowercase letters, digits, dot, dash. */
export function safeFileName(name: string): string {
  const cleaned = name
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^[-.]+|[-.]+$/g, "")
    .slice(-60);
  return cleaned || "file";
}

/**
 * POST /uploads  {files: [{name, contentType, size}]}
 * Returns presigned PUT URLs under sellers/<id>/uploads/. Type and size are signed
 * into each URL, so S3 refuses a different file.
 */
export const handler = withHandler<AuthedEvent>(async (event) => {
  const { sellerId } = getAuth(event);
  if (event.routeKey !== "POST /uploads") throw notFound();
  const { files } = parseBody(event, UploadRequest);

  const uploads = await Promise.all(
    files.map(async (f) => {
      const key = `${sellerUploadPrefix(sellerId)}${ulid()}-${safeFileName(f.name)}`;
      const url = await storage.presignPut(key, f.contentType, f.size);
      return { key, url, method: "PUT" as const, headers: { "content-type": f.contentType } };
    }),
  );
  return json(200, { uploads });
});
