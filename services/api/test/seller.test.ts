import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { handler } from "../src/handlers/seller";
import { installFakeDynamo } from "./helpers/fakeDynamo";
import { body, makeEvent, validProfile, validSettings } from "./helpers/events";

let db: ReturnType<typeof installFakeDynamo>;
beforeEach(() => (db = installFakeDynamo()));
afterEach(() => db.restore());

const putProfile = (b: unknown, sellerId = "seller-a") =>
  handler(makeEvent("PUT /seller/profile", { sellerId, body: b }));

describe("profile", () => {
  it("GET returns null before the seller exists", async () => {
    const res = await handler(makeEvent("GET /seller/profile"));
    expect(res.statusCode).toBe(200);
    expect(body(res)).toEqual({ profile: null });
  });

  it("first PUT requires termsAccepted", async () => {
    const res = await putProfile(validProfile);
    expect(res.statusCode).toBe(400);
    expect(body(res).error.fields).toHaveProperty("termsAccepted");
    expect(db.store.size).toBe(0);
  });

  it("first PUT creates the seller", async () => {
    const res = await putProfile({ ...validProfile, termsAccepted: true });
    expect(res.statusCode).toBe(201);
    const stored = db.get("SELLER#seller-a", "PROFILE")!;
    expect(stored).toMatchObject({
      businessName: "Thandi's Bakes",
      status: "ONBOARDING",
      onboardingStep: "products",
    });
    expect(stored.termsAcceptedAt).toBeTypeOf("string");
    expect(stored).not.toHaveProperty("termsAccepted");
    expect(stored).not.toHaveProperty("website"); // "" is not stored
  });

  it("later PUTs update fields but keep system fields", async () => {
    await putProfile({ ...validProfile, termsAccepted: true });
    const before = db.get("SELLER#seller-a", "PROFILE")!;
    const res = await putProfile({ ...validProfile, businessName: "Thandi's Cakes", email: "" });
    expect(res.statusCode).toBe(200);
    const after = db.get("SELLER#seller-a", "PROFILE")!;
    expect(after.businessName).toBe("Thandi's Cakes");
    expect(after).not.toHaveProperty("email");
    expect(after.createdAt).toBe(before.createdAt);
    expect(after.termsAcceptedAt).toBe(before.termsAcceptedAt);
    expect(after.status).toBe("ONBOARDING");
  });

  it("cannot set system fields through the body", async () => {
    await putProfile({ ...validProfile, termsAccepted: true, status: "READY", onboardingStep: "done" });
    expect(db.get("SELLER#seller-a", "PROFILE")).toMatchObject({ status: "ONBOARDING", onboardingStep: "products" });
  });

  it("returns 400 with field errors for invalid input", async () => {
    const res = await putProfile({ businessName: "", category: "nope", languages: [], email: "bad" });
    expect(res.statusCode).toBe(400);
    const { fields } = body(res).error;
    expect(Object.keys(fields)).toEqual(expect.arrayContaining(["businessName", "category", "area", "languages", "email"]));
  });

  it("GET does not expose key attributes", async () => {
    await putProfile({ ...validProfile, termsAccepted: true });
    const { profile } = body(await handler(makeEvent("GET /seller/profile")));
    expect(profile.businessName).toBe("Thandi's Bakes");
    expect(profile).not.toHaveProperty("PK");
    expect(profile).not.toHaveProperty("SK");
  });
});

describe("settings", () => {
  it("requires a profile first", async () => {
    const res = await handler(makeEvent("PUT /seller/settings", { body: validSettings }));
    expect(res.statusCode).toBe(409);
    expect(body(res).error.code).toBe("PROFILE_REQUIRED");
  });

  it("saves and returns settings", async () => {
    await putProfile({ ...validProfile, termsAccepted: true });
    const put = await handler(makeEvent("PUT /seller/settings", { body: validSettings }));
    expect(put.statusCode).toBe(200);
    const { settings } = body(await handler(makeEvent("GET /seller/settings")));
    expect(settings).toMatchObject({ tone: "friendly", deliveryOptions: [{ feeCents: 5000 }] });
  });

  it("rejects fees that are not whole cents", async () => {
    await putProfile({ ...validProfile, termsAccepted: true });
    const res = await handler(
      makeEvent("PUT /seller/settings", {
        body: { ...validSettings, deliveryOptions: [{ name: "Courier", feeCents: 49.99, areas: [] }] },
      }),
    );
    expect(res.statusCode).toBe(400);
    expect(body(res).error.fields).toHaveProperty(["deliveryOptions.0.feeCents"]);
  });
});

it("unknown routes return 404", async () => {
  const res = await handler(makeEvent("DELETE /seller/profile"));
  expect(res.statusCode).toBe(404);
});
