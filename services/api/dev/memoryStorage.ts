/**
 * In-memory stand-in for lib/s3.ts `storage`, used by tests and the local dev server.
 * URLs point at `${baseUrl}/<key>`; the dev server serves PUT/GET there.
 */
export function createMemoryStorage(baseUrl: string) {
  const objects = new Map<string, { contentType: string; bytes: Uint8Array }>();
  const signedPuts = new Map<string, { contentType: string; size: number }>();
  const url = (key: string) => `${baseUrl}/${key.split("/").map(encodeURIComponent).join("/")}`;
  return {
    objects,
    signedPuts,
    async presignPut(key: string, contentType: string, size: number) {
      signedPuts.set(key, { contentType, size });
      return `${url(key)}?signed=put`;
    },
    async presignGet(key: string) {
      return `${url(key)}?signed=get`;
    },
    async head(key: string) {
      const o = objects.get(key);
      return o ? { size: o.bytes.byteLength, contentType: o.contentType } : null;
    },
    async getBytes(key: string) {
      const o = objects.get(key);
      if (!o) throw Object.assign(new Error("NoSuchKey"), { name: "NoSuchKey" });
      return o.bytes;
    },
    /** Simulates the browser's PUT to a presigned URL, enforcing the signed type and size. */
    receivePut(key: string, contentType: string, bytes: Uint8Array): boolean {
      const signed = signedPuts.get(key);
      if (!signed || signed.contentType !== contentType || signed.size !== bytes.byteLength) return false;
      objects.set(key, { contentType, bytes });
      return true;
    },
  };
}
