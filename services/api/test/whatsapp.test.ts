import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";
import { handler } from "../src/handlers/whatsapp";
import { MetaError, meta } from "../src/lib/meta";
import { secrets } from "../src/lib/ssm";
import { installFakeDynamo } from "./helpers/fakeDynamo";
import { installFakeStorage } from "./helpers/fakeStorage";
import { body, makeEvent, validProfile } from "./helpers/events";

const TOKEN = "EAAG_SUPERSECRET_BUSINESS_TOKEN";
const WABA = "1111111111";
const PHONE = "2222222222";

let db: ReturnType<typeof installFakeDynamo>;
let s3: ReturnType<typeof installFakeStorage>;
let vault: Map<string, string>;
let m: { [K in keyof typeof meta]: MockInstance<(typeof meta)[K]> };
let logs: MockInstance[];

beforeEach(() => {
  process.env.FEATURE_WHATSAPP_CONNECT = "true";
  process.env.META_APP_ID = "999";
  process.env.META_APP_SECRET_PARAM = "/app/meta-app-secret";
  db = installFakeDynamo();
  s3 = installFakeStorage();
  vault = new Map([["/app/meta-app-secret", "app-secret"]]);
  vi.spyOn(secrets, "get").mockImplementation(async (n) => {
    const v = vault.get(n);
    if (!v) throw Object.assign(new Error("ParameterNotFound"), { name: "ParameterNotFound" });
    return v;
  });
  vi.spyOn(secrets, "put").mockImplementation(async (n, v) => void vault.set(n, v));
  m = {
    exchangeCode: vi.spyOn(meta, "exchangeCode").mockResolvedValue(TOKEN),
    listPhoneNumberIds: vi.spyOn(meta, "listPhoneNumberIds").mockResolvedValue([PHONE]),
    subscribeApp: vi.spyOn(meta, "subscribeApp").mockResolvedValue(),
    register: vi.spyOn(meta, "register").mockResolvedValue(),
    getPhoneNumber: vi.spyOn(meta, "getPhoneNumber").mockResolvedValue({
      id: PHONE,
      display_phone_number: "+27 82 123 4567",
      verified_name: "Thandi's Bakes",
      name_status: "APPROVED",
      quality_rating: "GREEN",
    }),
    getBusinessProfile: vi.spyOn(meta, "getBusinessProfile").mockResolvedValue({ about: "Fresh daily", websites: [] }),
    updateBusinessProfile: vi.spyOn(meta, "updateBusinessProfile").mockResolvedValue(),
    uploadProfilePhoto: vi.spyOn(meta, "uploadProfilePhoto").mockResolvedValue("4::handle"),
    requestDisplayName: vi.spyOn(meta, "requestDisplayName").mockResolvedValue(),
    sendText: vi.spyOn(meta, "sendText").mockResolvedValue("wamid.out"),
    markRead: vi.spyOn(meta, "markRead").mockResolvedValue(),
    sendImage: vi.spyOn(meta, "sendImage").mockResolvedValue("wamid.img"),
    sendInteractive: vi.spyOn(meta, "sendInteractive").mockResolvedValue("wamid.int"),
    downloadMedia: vi.spyOn(meta, "downloadMedia").mockResolvedValue("too_large"),
  };
  logs = (["log", "info", "warn", "error"] as const).map((k) => vi.spyOn(console, k).mockImplementation(() => {}));
  db.put({ PK: "SELLER#A", SK: "PROFILE", ...validProfile, status: "ONBOARDING" });
});
afterEach(() => {
  db.restore();
  s3.restore();
  vi.restoreAllMocks();
  delete process.env.FEATURE_WHATSAPP_CONNECT;
});

const ev = (routeKey: string, b?: unknown, opts: { sellerId?: string; role?: string } = {}) =>
  makeEvent(routeKey, { claims: { sub: opts.sellerId ?? "A", ...(opts.role ? { role: opts.role } : {}) }, body: b });
const connect = (opts: { sellerId?: string; role?: string } = {}, b: unknown = { code: "abc", wabaId: WABA, phoneNumberId: PHONE }) =>
  handler(ev("POST /seller/whatsapp/connect", b, opts));
const status = (sellerId = "A") => handler(ev("GET /seller/whatsapp", undefined, { sellerId }));

describe("POST /seller/whatsapp/connect", () => {
  it("exchanges the code, stores the token, subscribes, registers and saves the number", async () => {
    const res = await connect();
    expect(res.statusCode).toBe(200);
    expect(m.exchangeCode).toHaveBeenCalledWith("abc", "999", "app-secret");
    expect(m.listPhoneNumberIds).toHaveBeenCalledWith(WABA, TOKEN);
    expect(vault.get("/app/sellers/A/meta-token")).toBe(TOKEN);
    expect(m.subscribeApp).toHaveBeenCalledWith(WABA, TOKEN);
    const pin = vault.get("/app/sellers/A/whatsapp-pin")!;
    expect(pin).toMatch(/^\d{6}$/);
    expect(m.register).toHaveBeenCalledWith(PHONE, pin, TOKEN);

    expect(db.get("SELLER#A", "WHATSAPP")).toMatchObject({
      wabaId: WABA,
      phoneNumberId: PHONE,
      displayPhoneNumber: "+27 82 123 4567",
      displayName: "Thandi's Bakes",
      nameStatus: "APPROVED",
      qualityRating: "GREEN",
      tokenParamName: "/app/sellers/A/meta-token",
      status: "CONNECTED",
      GSI1PK: `PHONE#${PHONE}`,
      GSI1SK: "SELLER#A",
    });
    expect(body(res).whatsapp).toMatchObject({ connected: true, displayName: "Thandi's Bakes" });
  });

  it("reuses the existing PIN when reconnecting", async () => {
    vault.set("/app/sellers/A/whatsapp-pin", "123456");
    await connect();
    expect(m.register).toHaveBeenCalledWith(PHONE, "123456", TOKEN);
  });

  it("is switched off by the feature flag", async () => {
    process.env.FEATURE_WHATSAPP_CONNECT = "false";
    const res = await connect();
    expect(res.statusCode).toBe(403);
    expect(m.exchangeCode).not.toHaveBeenCalled();
  });

  it("is owner only", async () => {
    expect((await connect({ role: "staff" })).statusCode).toBe(403);
    expect(m.exchangeCode).not.toHaveBeenCalled();
  });

  it("needs a profile", async () => {
    expect((await connect({ sellerId: "NEW" })).statusCode).toBe(409);
  });

  it("validates the body", async () => {
    const res = await connect({}, { code: "", wabaId: "x", phoneNumberId: "../1" });
    expect(res.statusCode).toBe(400);
    expect(Object.keys(body(res).error.fields)).toEqual(expect.arrayContaining(["code", "wabaId", "phoneNumberId"]));
  });

  it("explains an expired code and stores nothing", async () => {
    m.exchangeCode.mockRejectedValue(new MetaError(400, 100, "Invalid verification code"));
    const res = await connect();
    expect(res.statusCode).toBe(400);
    expect(body(res).error.code).toBe("WHATSAPP_CODE_INVALID");
    expect(vault.has("/app/sellers/A/meta-token")).toBe(false);
  });

  it("refuses a phone number that is not in the connected WABA", async () => {
    m.listPhoneNumberIds.mockResolvedValue(["3333"]);
    const res = await connect();
    expect(res.statusCode).toBe(400);
    expect(vault.has("/app/sellers/A/meta-token")).toBe(false);
    expect(m.register).not.toHaveBeenCalled();
  });

  it("refuses a number already connected to another seller", async () => {
    db.put({ PK: "SELLER#B", SK: "WHATSAPP", status: "CONNECTED", GSI1PK: `PHONE#${PHONE}`, GSI1SK: "SELLER#B" });
    const res = await connect();
    expect(res.statusCode).toBe(409);
    expect(body(res).error.code).toBe("PHONE_IN_USE");
    expect(m.exchangeCode).not.toHaveBeenCalled();
  });

  it("explains a two-step verification PIN mismatch", async () => {
    m.register.mockRejectedValue(new MetaError(400, 133005, "Two step verification PIN Mismatch"));
    const res = await connect();
    expect(res.statusCode).toBe(409);
    expect(body(res).error.message).toMatch(/two-step verification/);
    expect(db.get("SELLER#A", "WHATSAPP")).toBeUndefined();
  });

  it("still connects when registration times out but Meta finished it", async () => {
    m.register.mockRejectedValue(new MetaError(0, undefined, "Could not reach Meta"));
    m.getPhoneNumber.mockResolvedValue({ id: PHONE, verified_name: "Thandi's Bakes", name_status: "APPROVED", status: "CONNECTED" });
    const res = await connect();
    expect(res.statusCode).toBe(200);
    expect(db.get("SELLER#A", "WHATSAPP")?.status).toBe("CONNECTED");
  });

  it("asks to try again when registration times out and the number is not ready", async () => {
    m.register.mockRejectedValue(new MetaError(0, undefined, "Could not reach Meta"));
    m.getPhoneNumber.mockResolvedValue({ id: PHONE, status: "PENDING" });
    const res = await connect();
    expect(res.statusCode).toBe(503);
    expect(body(res).error.message).toMatch(/try again/);
    expect(db.get("SELLER#A", "WHATSAPP")).toBeUndefined();
  });
});

describe("GET /seller/whatsapp", () => {
  it("reports not connected, with the flag", async () => {
    expect(body(await status()).whatsapp).toEqual({ connected: false, connectEnabled: true });
  });

  it("refreshes status and business profile from Meta", async () => {
    await connect();
    m.getPhoneNumber.mockResolvedValue({ id: PHONE, verified_name: "Thandi's Bakes", name_status: "APPROVED", quality_rating: "YELLOW" });
    const { whatsapp } = body(await status());
    expect(whatsapp).toMatchObject({ connected: true, qualityRating: "YELLOW", businessProfile: { about: "Fresh daily" } });
    expect(db.get("SELLER#A", "WHATSAPP")?.qualityRating).toBe("YELLOW");
  });

  it("falls back to saved data when Meta is down", async () => {
    await connect();
    m.getPhoneNumber.mockRejectedValue(new MetaError(0, undefined, "down"));
    const { whatsapp } = body(await status());
    expect(whatsapp).toMatchObject({ connected: true, stale: true, displayName: "Thandi's Bakes" });
  });

  it("is per seller", async () => {
    await connect();
    expect(body(await status("B")).whatsapp.connected).toBe(false);
  });
});

describe("display name", () => {
  const submit = (name: unknown, role?: string) => handler(ev("POST /seller/whatsapp/display-name", { displayName: name }, { role }));

  it("submits for review and re-registers after approval", async () => {
    await connect();
    const res = await submit("Thandi's Cakes");
    expect(res.statusCode).toBe(200);
    expect(m.requestDisplayName).toHaveBeenCalledWith(PHONE, "Thandi's Cakes", TOKEN);
    expect(body(res).whatsapp).toMatchObject({ pendingDisplayName: "Thandi's Cakes", pendingNameStatus: "PENDING_REVIEW" });

    // Still pending: no re-registration.
    m.register.mockClear();
    m.getPhoneNumber.mockResolvedValue({ id: PHONE, verified_name: "Thandi's Bakes", name_status: "APPROVED", new_name_status: "PENDING_REVIEW" });
    await status();
    expect(m.register).not.toHaveBeenCalled();

    // Approved: register again so the name takes effect.
    m.getPhoneNumber.mockResolvedValue({ id: PHONE, verified_name: "Thandi's Cakes", name_status: "APPROVED" });
    const { whatsapp } = body(await status());
    expect(m.register).toHaveBeenCalledWith(PHONE, vault.get("/app/sellers/A/whatsapp-pin"), TOKEN);
    expect(whatsapp.displayName).toBe("Thandi's Cakes");
    expect(whatsapp.pendingDisplayName).toBeUndefined();
  });

  it("is owner only and needs a connected number", async () => {
    expect((await submit("New Name")).statusCode).toBe(409);
    await connect();
    expect((await submit("New Name", "staff")).statusCode).toBe(403);
    expect((await submit("ab")).statusCode).toBe(400);
  });
});

describe("PUT /seller/whatsapp/profile", () => {
  const update = (b: unknown) => handler(ev("PUT /seller/whatsapp/profile", b));

  it("sends only the fields given", async () => {
    await connect();
    const res = await update({ about: "Cakes for every occasion", vertical: "RESTAURANT", websites: ["https://thandi.co.za"], email: "" });
    expect(res.statusCode).toBe(200);
    expect(m.updateBusinessProfile).toHaveBeenCalledWith(PHONE, TOKEN, {
      about: "Cakes for every occasion",
      vertical: "RESTAURANT",
      websites: ["https://thandi.co.za"],
    });
  });

  it("uploads a profile photo and passes its handle", async () => {
    await connect();
    const key = "sellers/A/uploads/01J00000000000000000000000-logo.jpg";
    s3.upload(key, "image/jpeg", 2000);
    await update({ profilePhotoKey: key });
    expect(m.uploadProfilePhoto).toHaveBeenCalledWith("999", TOKEN, expect.any(Uint8Array), "image/jpeg");
    expect(m.updateBusinessProfile.mock.calls[0][2]).toEqual({ profile_picture_handle: "4::handle" });
  });

  it("rejects another seller's photo, PDFs and invalid fields", async () => {
    await connect();
    s3.upload("sellers/B/uploads/x.jpg");
    expect((await update({ profilePhotoKey: "sellers/B/uploads/x.jpg" })).statusCode).toBe(400);
    s3.upload("sellers/A/uploads/x.pdf", "application/pdf");
    expect((await update({ profilePhotoKey: "sellers/A/uploads/x.pdf" })).statusCode).toBe(400);
    const res = await update({ about: "x".repeat(140), websites: ["a", "b", "c"], vertical: "NOT_A_BIZ" });
    expect(Object.keys(body(res).error.fields)).toEqual(expect.arrayContaining(["about", "websites", "vertical"]));
    expect(m.uploadProfilePhoto).not.toHaveBeenCalled();
  });

  it("needs a connected number", async () => {
    expect((await update({ about: "hi" })).statusCode).toBe(409);
  });
});

describe("the Meta token and PIN never leak", () => {
  it("are absent from DynamoDB, responses and logs", async () => {
    const out: string[] = [];
    out.push((await connect()).body ?? "");
    out.push((await status()).body ?? "");
    m.getPhoneNumber.mockRejectedValueOnce(new MetaError(500, 1, "boom"));
    out.push((await status()).body ?? "");
    out.push((await handler(ev("PUT /seller/whatsapp/profile", { about: "x" }))).body ?? "");
    m.register.mockRejectedValueOnce(new MetaError(400, 133005, "mismatch"));
    out.push((await connect()).body ?? "");
    const pin = vault.get("/app/sellers/A/whatsapp-pin")!;

    const everything = [JSON.stringify([...db.store.values()]), out.join("\n"), JSON.stringify(logs.flatMap((l) => l.mock.calls))];
    for (const text of everything) {
      expect(text).not.toContain("SUPERSECRET");
      expect(text).not.toContain(`"${pin}"`);
    }
  });
});

describe("meta.ts Graph requests", () => {
  let fetchSpy: MockInstance<typeof fetch>;
  beforeEach(() => {
    vi.mocked(meta.exchangeCode).mockRestore();
    vi.mocked(meta.register).mockRestore();
    vi.mocked(meta.requestDisplayName).mockRestore();
    vi.mocked(meta.uploadProfilePhoto).mockRestore();
    process.env.META_GRAPH_VERSION = "v27.0";
    fetchSpy = vi.spyOn(globalThis, "fetch");
  });
  const ok = (data: unknown) => new Response(JSON.stringify(data), { status: 200 });

  it("exchanges the code with client_id, client_secret and code", async () => {
    fetchSpy.mockResolvedValue(ok({ access_token: "tok", token_type: "bearer" }));
    expect(await meta.exchangeCode("c0de", "999", "s3cret")).toBe("tok");
    const url = new URL(String(fetchSpy.mock.calls[0][0]));
    expect(url.origin + url.pathname).toBe("https://graph.facebook.com/v27.0/oauth/access_token");
    expect(Object.fromEntries(url.searchParams)).toEqual({ client_id: "999", client_secret: "s3cret", code: "c0de" });
  });

  it("registers with messaging_product and pin, bearer token in the header", async () => {
    fetchSpy.mockResolvedValue(ok({ success: true }));
    await meta.register("222", "123456", "tok");
    const [url, init] = fetchSpy.mock.calls[0];
    expect(String(url)).toBe("https://graph.facebook.com/v27.0/222/register");
    expect(init?.method).toBe("POST");
    expect(JSON.parse(String(init?.body))).toEqual({ messaging_product: "whatsapp", pin: "123456" });
    expect((init?.headers as Record<string, string>).authorization).toBe("Bearer tok");
  });

  it("submits a display name as new_display_name", async () => {
    fetchSpy.mockResolvedValue(ok({ success: true }));
    await meta.requestDisplayName("222", "Thandi's Cakes", "tok");
    const url = new URL(String(fetchSpy.mock.calls[0][0]));
    expect(url.pathname).toBe("/v27.0/222");
    expect(url.searchParams.get("new_display_name")).toBe("Thandi's Cakes");
  });

  it("uploads a photo in two steps and returns the handle", async () => {
    fetchSpy.mockResolvedValueOnce(ok({ id: "upload:abc" })).mockResolvedValueOnce(ok({ h: "4::xyz" }));
    expect(await meta.uploadProfilePhoto("999", "tok", new Uint8Array(10), "image/png")).toBe("4::xyz");
    const first = new URL(String(fetchSpy.mock.calls[0][0]));
    expect(first.pathname).toBe("/v27.0/999/uploads");
    expect(Object.fromEntries(first.searchParams)).toMatchObject({ file_length: "10", file_type: "image/png" });
    const [url2, init2] = fetchSpy.mock.calls[1];
    expect(String(url2)).toBe("https://graph.facebook.com/v27.0/upload:abc");
    expect(init2?.headers).toMatchObject({ authorization: "OAuth tok", file_offset: "0" });
  });

  it("turns Graph errors into MetaError with the code", async () => {
    fetchSpy.mockResolvedValue(new Response(JSON.stringify({ error: { code: 133005, message: "PIN mismatch" } }), { status: 400 }));
    await expect(meta.register("222", "000000", "tok")).rejects.toMatchObject({ name: "MetaError", code: 133005, status: 400 });
  });
});
