import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";
import { handler, yocoKeyParam } from "../src/handlers/payments";
import { secrets } from "../src/lib/ssm";
import { yoco } from "../src/lib/yoco";
import { installFakeDynamo } from "./helpers/fakeDynamo";
import { body, makeEvent, validProfile } from "./helpers/events";

// Fake key, built in parts so secret scanners (e.g. GitHub push protection) don't flag it.
const KEY = ["sk", "live", "SUPERSECRET1234567890abcdef"].join("_");

let db: ReturnType<typeof installFakeDynamo>;
let verify: MockInstance<typeof yoco.verifySecretKey>;
let put: MockInstance<typeof secrets.put>;
let logs: MockInstance[];

beforeEach(() => {
  db = installFakeDynamo();
  verify = vi.spyOn(yoco, "verifySecretKey").mockResolvedValue("valid");
  put = vi.spyOn(secrets, "put").mockResolvedValue();
  logs = (["log", "info", "warn", "error", "debug"] as const).map((m) =>
    vi.spyOn(console, m).mockImplementation(() => {}),
  );
  db.put({ PK: "SELLER#A", SK: "PROFILE", ...validProfile, status: "ONBOARDING" });
});
afterEach(() => {
  db.restore();
  vi.restoreAllMocks();
});

const connect = (secretKey: unknown, opts: { sellerId?: string; role?: string } = {}) =>
  handler(
    makeEvent("PUT /seller/payments/yoco", {
      claims: { sub: opts.sellerId ?? "A", ...(opts.role ? { role: opts.role } : {}) },
      body: { secretKey },
    }),
  );
const status = (sellerId = "A") => handler(makeEvent("GET /seller/payments", { sellerId }));

describe("PUT /seller/payments/yoco", () => {
  it("verifies the key, stores it in Parameter Store and only the name in DynamoDB", async () => {
    const res = await connect(KEY);
    expect(res.statusCode).toBe(200);
    expect(verify).toHaveBeenCalledWith(KEY);
    expect(put).toHaveBeenCalledWith("/app/sellers/A/yoco-secret-key", KEY, expect.any(String));
    expect(db.get("SELLER#A", "PAYMENTS")).toMatchObject({
      provider: "yoco",
      keyParamName: yocoKeyParam("A"),
      status: "CONNECTED",
      mode: "live",
    });
    expect(body(res)).toEqual({
      payments: { provider: "yoco", status: "CONNECTED", mode: "live", connectedAt: expect.any(String) },
    });
  });

  it("detects test keys", async () => {
    await connect("sk_test_abc123");
    expect(db.get("SELLER#A", "PAYMENTS")?.mode).toBe("test");
  });

  it("rejects a key Yoco does not accept, storing nothing", async () => {
    verify.mockResolvedValue("invalid");
    const res = await connect(KEY);
    expect(res.statusCode).toBe(400);
    expect(body(res).error.fields.secretKey).toMatch(/did not accept/);
    expect(put).not.toHaveBeenCalled();
    expect(db.get("SELLER#A", "PAYMENTS")).toBeUndefined();
  });

  it("returns 503 when Yoco cannot be reached, storing nothing", async () => {
    verify.mockResolvedValue("unavailable");
    const res = await connect(KEY);
    expect(res.statusCode).toBe(503);
    expect(put).not.toHaveBeenCalled();
  });

  it("validates the key format before calling Yoco", async () => {
    for (const bad of ["pk_live_abc", "sk_live_", "", 123, "sk_live_abc def"]) {
      const res = await connect(bad);
      expect(res.statusCode).toBe(400);
      expect(body(res).error.fields).toHaveProperty("secretKey");
    }
    expect(verify).not.toHaveBeenCalled();
  });

  it("only the owner may connect Yoco", async () => {
    const res = await connect(KEY, { role: "staff" });
    expect(res.statusCode).toBe(403);
    expect(verify).not.toHaveBeenCalled();
    expect(put).not.toHaveBeenCalled();
    expect((await connect(KEY, { role: "owner" })).statusCode).toBe(200);
  });

  it("needs a profile first", async () => {
    const res = await connect(KEY, { sellerId: "NEW" });
    expect(res.statusCode).toBe(409);
    expect(verify).not.toHaveBeenCalled();
  });
});

describe("GET /seller/payments", () => {
  it("returns null before connecting and status after, never the key", async () => {
    expect(body(await status())).toEqual({ payments: null });
    await connect(KEY);
    const res = await status();
    expect(body(res).payments).toMatchObject({ status: "CONNECTED", mode: "live" });
    expect(res.body).not.toContain("sk_");
    expect(res.body).not.toContain("keyParamName");
  });

  it("seller B cannot see A's payment status", async () => {
    await connect(KEY);
    expect(body(await status("B"))).toEqual({ payments: null });
  });
});

describe("the Yoco key never leaks", () => {
  it("is absent from DynamoDB, responses and logs on every path", async () => {
    const responses: string[] = [];
    responses.push((await connect(KEY)).body ?? "");
    verify.mockResolvedValueOnce("invalid");
    responses.push((await connect(KEY)).body ?? "");
    verify.mockResolvedValueOnce("unavailable");
    responses.push((await connect(KEY)).body ?? "");
    put.mockRejectedValueOnce(new Error("ssm down"));
    responses.push((await connect(KEY)).body ?? "");
    responses.push((await status()).body ?? "");

    const secretPart = "SUPERSECRET";
    expect(JSON.stringify([...db.store.values()])).not.toContain(secretPart);
    expect(responses.join("\n")).not.toContain(secretPart);
    const logged = JSON.stringify(logs.flatMap((l) => l.mock.calls));
    expect(logged).not.toContain(secretPart);
  });
});

describe("yoco.verifySecretKey", () => {
  let fetchSpy: MockInstance<typeof fetch>;
  beforeEach(() => {
    verify.mockRestore();
    fetchSpy = vi.spyOn(globalThis, "fetch");
  });

  it("calls GET /api/webhooks with the key as a bearer token", async () => {
    fetchSpy.mockResolvedValue(new Response('{"subscriptions":[]}', { status: 200 }));
    expect(await yoco.verifySecretKey(KEY)).toBe("valid");
    const [url, init] = fetchSpy.mock.calls[0];
    expect(url).toBe("https://payments.yoco.com/api/webhooks");
    expect(init?.method).toBe("GET");
    expect((init?.headers as Record<string, string>).authorization).toBe(`Bearer ${KEY}`);
  });

  it.each([
    [403, "invalid"],
    [401, "invalid"],
    [500, "unavailable"],
    [429, "unavailable"],
  ])("maps HTTP %i to %s", async (code, expected) => {
    fetchSpy.mockResolvedValue(new Response("{}", { status: code }));
    expect(await yoco.verifySecretKey(KEY)).toBe(expected);
  });

  it("treats network errors as unavailable", async () => {
    fetchSpy.mockRejectedValue(new TypeError("fetch failed"));
    expect(await yoco.verifySecretKey(KEY)).toBe("unavailable");
  });
});
