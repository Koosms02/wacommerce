import { createPublicKey, createVerify, generateKeyPairSync, createSign } from "node:crypto";
import type { APIGatewayProxyEventV2 } from "aws-lambda";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { handler } from "../src/handler";
import { mailer } from "../src/mailer";
import { testLogin } from "../src/testLogin";
import { store, type CodeRecord, type Store } from "../src/store";
import { resetKeyCache, signer } from "../src/tokens";

const DASHBOARD = "https://dashboard.test/auth/callback";
const STATE = "6f1c2c5e-7a51-4d7e-9a4f-1f2a3b4c5d6e";
const HOST = "abc123.execute-api.af-south-1.amazonaws.com";
const ISSUER = `https://${HOST}`;

const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });

// ---------- fakes ----------

function installFakeStore() {
  const codes = new Map<string, CodeRecord>();
  const users = new Map<string, string>();
  let n = 0;
  const fake: Store = {
    async getCode(email) {
      const r = codes.get(email);
      return r && { ...r };
    },
    async putCode(r) {
      codes.set(r.email, { ...r });
    },
    async restoreCode(email, previous) {
      if (previous) codes.set(email, { ...previous });
      else codes.delete(email);
    },
    async claimAttempt(email, hash, max) {
      const r = codes.get(email);
      if (!r || r.hash !== hash || r.attempts >= max) return false;
      r.attempts += 1;
      return true;
    },
    async consumeCode(email, hash) {
      const r = codes.get(email);
      if (!r || r.hash !== hash) return false;
      delete r.hash;
      delete r.salt;
      delete r.codeExpiresAt;
      return true;
    },
    async getOrCreateUser(email) {
      if (!users.has(email)) users.set(email, `01USER${String(++n).padStart(20, "0")}`);
      return users.get(email)!;
    },
  };
  Object.assign(store, fake);
  return { codes, users };
}

let sent: { to: string; code: string }[];

beforeEach(() => {
  process.env.TOKEN_AUDIENCE = "wacommerce-api";
  process.env.FROM_EMAIL = "no-reply@seller.test";
  process.env.ALLOWED_REDIRECT_URIS = `${DASHBOARD}, http://localhost:3000/auth/callback`;
  process.env.TOKEN_TTL_SECONDS = "43200";
  delete process.env.ISSUER;
  delete process.env.TEST_LOGIN_EMAILS;
  installFakeStore();
  sent = [];
  vi.spyOn(mailer, "sendCode").mockImplementation(async (to, code) => {
    sent.push({ to, code });
  });
  vi.spyOn(signer, "publicKeyDer").mockResolvedValue(publicKey.export({ format: "der", type: "spki" }));
  vi.spyOn(signer, "sign").mockImplementation(async (msg) => {
    return createSign("RSA-SHA256").update(msg).sign(privateKey);
  });
  resetKeyCache();
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

// ---------- helpers ----------

function event(routeKey: string, opts: { query?: Record<string, string>; form?: Record<string, string> } = {}) {
  const [method, path] = routeKey.split(" ");
  return {
    version: "2.0",
    routeKey,
    rawPath: path,
    rawQueryString: new URLSearchParams(opts.query).toString(),
    queryStringParameters: opts.query,
    headers: {},
    body: opts.form ? Buffer.from(new URLSearchParams(opts.form).toString()).toString("base64") : undefined,
    isBase64Encoded: Boolean(opts.form),
    requestContext: {
      domainName: HOST,
      requestId: "req-1",
      routeKey,
      http: { method, path, protocol: "HTTP/1.1", sourceIp: "127.0.0.1", userAgent: "vitest" },
    },
  } as unknown as APIGatewayProxyEventV2;
}

const flow = { redirect_uri: DASHBOARD, state: STATE };
const call = async (routeKey: string, opts?: Parameters<typeof event>[1]) => {
  const res = await handler(event(routeKey, opts));
  return { status: res.statusCode!, body: String(res.body), headers: res.headers ?? {} };
};

const requestCode = (email = "thandi@example.co.za") => call("POST /login", { form: { ...flow, email } });
const verify = (code: string, email = "thandi@example.co.za") =>
  call("POST /login/verify", { form: { ...flow, email, code } });

function extractToken(html: string): string {
  const m = html.match(/name="access_token" value="([^"]+)"/);
  if (!m) throw new Error("no token in page");
  return m[1];
}

function decode(token: string) {
  const [h, p, s] = token.split(".");
  const ok = createVerify("RSA-SHA256").update(`${h}.${p}`).verify(publicKey, Buffer.from(s, "base64url"));
  return {
    valid: ok,
    header: JSON.parse(Buffer.from(h, "base64url").toString()),
    payload: JSON.parse(Buffer.from(p, "base64url").toString()),
  };
}

// ---------- tests ----------

describe("discovery and keys", () => {
  it("publishes the issuer and JWKS URL from its own address", async () => {
    const res = await call("GET /.well-known/openid-configuration");
    expect(res.status).toBe(200);
    expect(JSON.parse(res.body)).toMatchObject({
      issuer: ISSUER,
      jwks_uri: `${ISSUER}/.well-known/jwks.json`,
      id_token_signing_alg_values_supported: ["RS256"],
    });
  });

  it("uses ISSUER when set", async () => {
    process.env.ISSUER = "https://auth.example.co.za";
    const res = await call("GET /.well-known/openid-configuration");
    expect(JSON.parse(res.body).jwks_uri).toBe("https://auth.example.co.za/.well-known/jwks.json");
  });

  it("publishes the public key as an RS256 JWK that matches the signing key", async () => {
    const { keys } = JSON.parse((await call("GET /.well-known/jwks.json")).body);
    expect(keys).toHaveLength(1);
    expect(keys[0]).toMatchObject({ kty: "RSA", alg: "RS256", use: "sig" });
    expect(keys[0].kid).toBeTruthy();
    const fromJwk = createPublicKey({ key: keys[0], format: "jwk" });
    expect(fromJwk.export({ format: "der", type: "spki" })).toEqual(publicKey.export({ format: "der", type: "spki" }));
  });
});

describe("GET /login", () => {
  it("shows the email form for an allowed redirect URI", async () => {
    const res = await call("GET /login", { query: { ...flow, response_mode: "form_post" } });
    expect(res.status).toBe(200);
    expect(res.body).toContain('name="email"');
    expect(res.headers["content-security-policy"]).toContain("frame-ancestors 'none'");
  });

  it.each([
    ["an unknown redirect URI", { ...flow, redirect_uri: "https://evil.test/auth/callback" }],
    ["a redirect URI that only starts like an allowed one", { ...flow, redirect_uri: `${DASHBOARD}/../x` }],
    ["a missing state", { redirect_uri: DASHBOARD }],
    ["a state with markup", { ...flow, state: '"><script>alert(1)</script>' }],
    ["another response mode", { ...flow, response_mode: "query" }],
  ])("refuses %s", async (_label, query) => {
    const res = await call("GET /login", { query: query as Record<string, string> });
    expect(res.status).toBe(400);
    expect(res.body).not.toContain("<script>alert");
  });
});

describe("POST /login (send code)", () => {
  it("emails a 6-digit code and never shows it on the page", async () => {
    const res = await requestCode("  Thandi@Example.co.za ");
    expect(res.status).toBe(200);
    expect(sent).toHaveLength(1);
    expect(sent[0].to).toBe("thandi@example.co.za");
    expect(sent[0].code).toMatch(/^\d{6}$/);
    expect(res.body).not.toContain(sent[0].code);
    expect(res.body).toContain('name="code"');
  });

  it("returns 400 for an invalid email", async () => {
    const res = await requestCode("not-an-email");
    expect(res.status).toBe(400);
    expect(res.body).toContain("Enter a valid email address");
    expect(sent).toHaveLength(0);
  });

  it("refuses an unknown redirect URI before sending anything", async () => {
    const res = await call("POST /login", { form: { ...flow, redirect_uri: "https://evil.test/cb", email: "a@b.co" } });
    expect(res.status).toBe(400);
    expect(sent).toHaveLength(0);
  });

  it("does not send a second code within a minute", async () => {
    await requestCode();
    const res = await requestCode();
    expect(sent).toHaveLength(1);
    expect(res.body).toContain("less than a minute ago");
  });

  it("allows at most 5 codes per hour per email", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const start = new Date("2026-12-11T08:00:00Z").getTime();
    for (let i = 0; i < 5; i++) {
      vi.setSystemTime(start + i * 61_000);
      expect((await requestCode()).status).toBe(200);
    }
    vi.setSystemTime(start + 5 * 61_000);
    expect((await requestCode()).status).toBe(429);
    expect(sent).toHaveLength(5);

    vi.setSystemTime(start + 3601_000);
    expect((await requestCode()).status).toBe(200);
    expect(sent).toHaveLength(6);
  });
});

describe("POST /login/verify", () => {
  it("signs the seller in: posts a valid RS256 token back to the dashboard", async () => {
    await requestCode();
    const res = await verify(sent[0].code);
    expect(res.status).toBe(200);
    expect(res.body).toContain(`action="${DASHBOARD}"`);
    expect(res.body).toContain(`name="state" value="${STATE}"`);
    expect(res.body).toContain('name="expires_in" value="43200"');
    expect(res.headers["content-security-policy"]).toContain("form-action 'self' https://dashboard.test");

    const { valid, header, payload } = decode(extractToken(res.body));
    expect(valid).toBe(true);
    const { keys } = JSON.parse((await call("GET /.well-known/jwks.json")).body);
    expect(header).toEqual({ alg: "RS256", typ: "JWT", kid: keys[0].kid });
    expect(payload).toMatchObject({ iss: ISSUER, aud: "wacommerce-api", email: "thandi@example.co.za" });
    expect(payload.exp - payload.iat).toBe(43200);
    // sub becomes the seller ID: must pass the API's seller ID rule.
    expect(payload.sub).toMatch(/^[A-Za-z0-9_.-]{1,128}$/);
    expect(payload.role).toBeUndefined();
  });

  it("gives the same seller ID on every sign-in, and a different one per email", async () => {
    await requestCode();
    const first = decode(extractToken((await verify(sent[0].code)).body)).payload.sub;

    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(Date.now() + 61_000);
    await requestCode();
    const second = decode(extractToken((await verify(sent[1].code)).body)).payload.sub;
    expect(second).toBe(first);

    await requestCode("sipho@example.co.za");
    const other = decode(extractToken((await verify(sent[2].code, "sipho@example.co.za")).body)).payload.sub;
    expect(other).not.toBe(first);
  });

  it("rejects a wrong code and counts down the tries", async () => {
    await requestCode();
    const wrong = sent[0].code === "000000" ? "111111" : "000000";
    const res = await verify(wrong);
    expect(res.status).toBe(400);
    expect(res.body).toContain("try 4 more times");
    expect(res.body).not.toContain("access_token");
  });

  it("locks the code after 5 tries, even if the right code comes next", async () => {
    await requestCode();
    const wrong = sent[0].code === "000000" ? "111111" : "000000";
    for (let i = 0; i < 5; i++) await verify(wrong);
    const res = await verify(sent[0].code);
    expect(res.status).toBe(400);
    expect(res.body).toContain("Too many wrong tries");
  });

  it("works only once per code", async () => {
    await requestCode();
    expect((await verify(sent[0].code)).status).toBe(200);
    const again = await verify(sent[0].code);
    expect(again.status).toBe(400);
    expect(again.body).not.toContain("access_token");
  });

  it("rejects an expired code", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const start = Date.now();
    await requestCode();
    vi.setSystemTime(start + 601_000);
    const res = await verify(sent[0].code);
    expect(res.status).toBe(400);
    expect(res.body).toContain("expired");
  });

  it("rejects a code for another email", async () => {
    await requestCode();
    const res = await verify(sent[0].code, "sipho@example.co.za");
    expect(res.status).toBe(400);
    expect(res.body).not.toContain("access_token");
  });

  it("never posts the token to an unlisted redirect URI", async () => {
    await requestCode();
    const res = await call("POST /login/verify", {
      form: { ...flow, redirect_uri: "https://evil.test/cb", email: "thandi@example.co.za", code: sent[0].code },
    });
    expect(res.status).toBe(400);
    expect(res.body).not.toContain("access_token");
  });

  it("returns 400 for a code that is not 6 digits", async () => {
    await requestCode();
    const res = await verify("12ab");
    expect(res.status).toBe(400);
    expect(res.body).toContain("Enter the 6 digits");
  });
});

describe("errors and logging", () => {
  it("shows a generic page and logs neither the email nor the code when sending fails", async () => {
    vi.spyOn(mailer, "sendCode").mockRejectedValue(
      Object.assign(new Error("Connection to email failed for thandi@example.co.za"), {
        name: "TimeoutError",
        $metadata: { httpStatusCode: 503 },
      }),
    );
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const res = await requestCode();
    expect(res.status).toBe(500);
    const logged = log.mock.calls.flat().join(" ");
    expect(logged).toContain("TimeoutError");
    expect(logged).not.toContain("thandi");
  });

  it("says so when SES refuses the address, logs no email, and lets the seller retry at once", async () => {
    const send = vi.spyOn(mailer, "sendCode").mockRejectedValueOnce(
      Object.assign(new Error("Email address is not verified: thandi@example.co.za"), {
        name: "MessageRejected",
        $metadata: { httpStatusCode: 400 },
      }),
    );
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const res = await requestCode();
    expect(res.status).toBe(400);
    expect(res.body).toContain("could not send a code to this email address");
    expect(warn.mock.calls.flat().join(" ")).not.toContain("thandi");

    // No one-minute wait: nothing was sent the first time.
    const retry = await requestCode();
    expect(retry.status).toBe(200);
    expect(retry.body).not.toContain("less than a minute ago");
    expect(send).toHaveBeenCalledTimes(2);
    expect(sent).toHaveLength(1);
  });

  it("does not count a failed send towards the hourly limit", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const start = new Date("2026-12-11T08:00:00Z").getTime();
    vi.spyOn(mailer, "sendCode").mockRejectedValue(Object.assign(new Error("x"), { name: "MessageRejected" }));
    for (let i = 0; i < 6; i++) {
      vi.setSystemTime(start + i * 1000);
      expect((await requestCode()).status).toBe(400);
    }
  });

  it("returns 404 for unknown routes", async () => {
    expect((await call("GET /nope")).status).toBe(404);
  });
});

describe("test sign-in (testing only)", () => {
  beforeEach(() => {
    process.env.TEST_LOGIN_EMAILS = "tester@example.co.za, Other@Example.co.za";
    vi.spyOn(testLogin, "code").mockResolvedValue("424242");
  });

  it("signs a listed email in with the fixed code and sends no email", async () => {
    expect((await requestCode("Tester@example.co.za")).status).toBe(200);
    expect(sent).toHaveLength(0);
    const res = await verify("424242", "tester@example.co.za");
    expect(res.status).toBe(200);
    expect(decode(extractToken(res.body)).payload.email).toBe("tester@example.co.za");
  });

  it("still limits tries on the fixed code", async () => {
    await requestCode("tester@example.co.za");
    for (let i = 0; i < 5; i++) await verify("000000", "tester@example.co.za");
    expect((await verify("424242", "tester@example.co.za")).status).not.toBe(200);
  });

  it("emails a random code to everyone else", async () => {
    await requestCode("thandi@example.co.za");
    expect(sent).toHaveLength(1);
    expect((await verify("424242")).status).not.toBe(200);
  });

  it("falls back to an emailed code when the test code is not set up", async () => {
    vi.spyOn(testLogin, "code").mockResolvedValue(null);
    await requestCode("tester@example.co.za");
    expect(sent).toHaveLength(1);
  });
});
