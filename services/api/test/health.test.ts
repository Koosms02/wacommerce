import { describe, expect, it } from "vitest";
import type { APIGatewayProxyEventV2 } from "aws-lambda";
import { handler } from "../src/handlers/health";

describe("GET /health", () => {
  it("returns ok", async () => {
    const res = await handler({} as APIGatewayProxyEventV2);
    expect(res.statusCode).toBe(200);
    expect(JSON.parse(res.body as string)).toMatchObject({ ok: true });
  });
});
