import { GetObjectCommand, HeadObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

const client = new S3Client({});

function bucket(): string {
  const name = process.env.UPLOAD_BUCKET;
  if (!name) throw new Error("UPLOAD_BUCKET is not set");
  return name;
}

/** Every seller's files live under this prefix. */
export const sellerPrefix = (sellerId: string) => `sellers/${sellerId}/`;
export const sellerUploadPrefix = (sellerId: string) => `sellers/${sellerId}/uploads/`;

/**
 * True only for keys inside this seller's own folder. Rejects "..", "//" and
 * other tricks so a seller can never point at another seller's files.
 */
export function isSellerKey(sellerId: string, key: string): boolean {
  if (!key.startsWith(sellerPrefix(sellerId))) return false;
  const rest = key.slice(sellerPrefix(sellerId).length);
  return rest.length > 0 && !rest.split("/").some((part) => part === "" || part === "." || part === "..");
}

const UPLOAD_URL_SECONDS = 15 * 60;
const VIEW_URL_SECONDS = 60 * 60;

/**
 * Storage operations, grouped in one object so tests and the local dev server
 * can replace them.
 */
export const storage = {
  /** Presigned PUT. Content-Type and Content-Length are signed, so S3 rejects anything else. */
  async presignPut(key: string, contentType: string, size: number): Promise<string> {
    return getSignedUrl(
      client,
      new PutObjectCommand({ Bucket: bucket(), Key: key, ContentType: contentType, ContentLength: size }),
      { expiresIn: UPLOAD_URL_SECONDS, signableHeaders: new Set(["content-type", "content-length"]) },
    );
  },

  async presignGet(key: string): Promise<string> {
    return getSignedUrl(client, new GetObjectCommand({ Bucket: bucket(), Key: key }), {
      expiresIn: VIEW_URL_SECONDS,
    });
  },

  /** Size and type of an uploaded object, or null if it does not exist. */
  async head(key: string): Promise<{ size: number; contentType: string } | null> {
    try {
      const res = await client.send(new HeadObjectCommand({ Bucket: bucket(), Key: key }));
      return { size: res.ContentLength ?? 0, contentType: res.ContentType ?? "application/octet-stream" };
    } catch (err) {
      if (err instanceof Error && (err.name === "NotFound" || err.name === "NoSuchKey")) return null;
      throw err;
    }
  },

  /**
   * View URL that stays the same for an hour (signed at the start of the hour, valid 2 hours),
   * so pages that refresh often don't re-download photos and voice notes.
   */
  async presignGetStable(key: string): Promise<string> {
    const hour = new Date();
    hour.setUTCMinutes(0, 0, 0);
    return getSignedUrl(client, new GetObjectCommand({ Bucket: bucket(), Key: key }), {
      expiresIn: 2 * 60 * 60,
      signingDate: hour,
    });
  },

  async putBytes(key: string, bytes: Uint8Array, contentType: string): Promise<void> {
    await client.send(new PutObjectCommand({ Bucket: bucket(), Key: key, Body: bytes, ContentType: contentType }));
  },

  async getBytes(key: string): Promise<Uint8Array> {
    const res = await client.send(new GetObjectCommand({ Bucket: bucket(), Key: key }));
    if (!res.Body) throw new Error("Empty object body");
    return res.Body.transformToByteArray();
  },
};

/** Presign view URLs for a list of keys (signing is local, no network call). */
export async function viewUrls(keys: string[] | undefined): Promise<string[]> {
  return Promise.all((keys ?? []).map((k) => storage.presignGet(k)));
}
