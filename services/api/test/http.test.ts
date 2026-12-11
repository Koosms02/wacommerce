import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { ProfileInput } from "@wacommerce/shared";
import { parseBody, withHandler, json } from "../src/lib/http";
import { forbidden } from "../src/lib/errors";

describe("parseBody", () => {
  it("returns 400 with field errors for invalid input", async () => {
    const h = withHandler(async (event: { body?: string }) =>
      json(200, parseBody(event, ProfileInput)),
    );
    const res = await h({ body: JSON.stringify({ businessName: "", languages: [] }) });
    expect(res.statusCode).toBe(400);
    const body = JSON.parse(res.body as string);
    expect(body.error.code).toBe("VALIDATION_FAILED");
    expect(body.error.fields).toHaveProperty("businessName");
    expect(body.error.fields).toHaveProperty("category");
    expect(body.error.fields).toHaveProperty("languages");
  });

  it("returns 400 for malformed JSON", async () => {
    const h = withHandler(async (event: { body?: string }) =>
      json(200, parseBody(event, z.object({}))),
    );
    const res = await h({ body: "{not json" });
    expect(res.statusCode).toBe(400);
  });
});

describe("withHandler", () => {
  it("maps HttpError to its status", async () => {
    const res = await withHandler<object>(async () => {
      throw forbidden();
    })({});
    expect(res.statusCode).toBe(403);
  });

  it("hides unexpected errors and does not log the event", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const res = await withHandler<object>(async () => {
      throw new Error("boom");
    })({ headers: { authorization: "Bearer secret-token" } });
    expect(res.statusCode).toBe(500);
    expect(JSON.parse(res.body as string).error.message).not.toContain("boom");
    expect(spy.mock.calls.flat().join(" ")).not.toContain("secret-token");
    spy.mockRestore();
  });
});
