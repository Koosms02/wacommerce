import { vi } from "vitest";
import { storage } from "../../src/lib/s3";
import { createMemoryStorage } from "../../dev/memoryStorage";

/** Replace S3 with an in-memory store for the current test. */
export function installFakeStorage() {
  process.env.UPLOAD_BUCKET = "test-bucket";
  const mem = createMemoryStorage("https://s3.test");
  const spies = [
    vi.spyOn(storage, "presignPut").mockImplementation(mem.presignPut),
    vi.spyOn(storage, "presignGet").mockImplementation(mem.presignGet),
    vi.spyOn(storage, "head").mockImplementation(mem.head),
    vi.spyOn(storage, "getBytes").mockImplementation(mem.getBytes),
    vi.spyOn(storage, "presignGetStable").mockImplementation(mem.presignGet),
    vi.spyOn(storage, "putBytes").mockImplementation(async (key, bytes, contentType) => {
      mem.objects.set(key, { contentType, bytes });
    }),
  ];
  return {
    ...mem,
    /** Put a file as if the seller had uploaded it. */
    upload(key: string, contentType = "image/jpeg", size = 1000) {
      mem.objects.set(key, { contentType, bytes: new Uint8Array(size) });
    },
    restore: () => spies.forEach((s) => s.mockRestore()),
  };
}
