import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { handler, safeFileName } from "../src/handlers/uploads";
import { installFakeStorage } from "./helpers/fakeStorage";
import { body, makeEvent } from "./helpers/events";

let s3: ReturnType<typeof installFakeStorage>;
beforeEach(() => (s3 = installFakeStorage()));
afterEach(() => s3.restore());

const upload = (files: unknown, sellerId = "seller-a") =>
  handler(makeEvent("POST /uploads", { sellerId, body: { files } }));

describe("POST /uploads", () => {
  it("returns presigned PUT URLs under the seller's uploads folder", async () => {
    const res = await upload([
      { name: "Price List.PDF", contentType: "application/pdf", size: 2048 },
      { name: "IMG_0001.jpg", contentType: "image/jpeg", size: 4096 },
    ]);
    expect(res.statusCode).toBe(200);
    const { uploads } = body(res);
    expect(uploads).toHaveLength(2);
    for (const u of uploads) {
      expect(u.key).toMatch(/^sellers\/seller-a\/uploads\/[0-9A-Z]{26}-/);
      expect(u.method).toBe("PUT");
    }
    expect(uploads[0].key).toMatch(/-price-list.pdf$/);
    expect(uploads[1].headers).toEqual({ "content-type": "image/jpeg" });
  });

  it("signs the exact content type and size into each URL", async () => {
    const { uploads } = body(await upload([{ name: "a.png", contentType: "image/png", size: 1234 }]));
    expect(s3.signedPuts.get(uploads[0].key)).toEqual({ contentType: "image/png", size: 1234 });
  });

  it("rejects files over 5 MB, wrong types and too many files", async () => {
    const big = await upload([{ name: "a.jpg", contentType: "image/jpeg", size: 5 * 1024 * 1024 + 1 }]);
    expect(big.statusCode).toBe(400);
    expect(body(big).error.fields).toHaveProperty(["files.0.size"]);

    const exe = await upload([{ name: "a.exe", contentType: "application/x-msdownload", size: 10 }]);
    expect(body(exe).error.fields).toHaveProperty(["files.0.contentType"]);

    const many = await upload(Array.from({ length: 11 }, (_, i) => ({ name: `${i}.jpg`, contentType: "image/jpeg", size: 10 })));
    expect(body(many).error.fields).toHaveProperty("files");
    expect(s3.signedPuts.size).toBe(0);
  });
});

describe("safeFileName", () => {
  it("strips path tricks and odd characters", () => {
    expect(safeFileName("../../etc/passwd")).toBe("etc-passwd");
    expect(safeFileName("Thandi's Menu (2).JPG")).toBe("thandi-s-menu-2-.jpg");
    expect(safeFileName("///")).toBe("file");
  });
});
