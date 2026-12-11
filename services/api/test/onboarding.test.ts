import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { handler } from "../src/handlers/onboarding";
import { computeOnboarding } from "../src/lib/onboarding";
import { installFakeDynamo } from "./helpers/fakeDynamo";
import { body, makeEvent } from "./helpers/events";

describe("computeOnboarding", () => {
  it("starts at welcome for a new seller", () => {
    const s = computeOnboarding([]);
    expect(s.status).toBe("NEW");
    expect(s.nextStep).toBe("welcome");
  });

  it("moves through the steps in order", () => {
    const profile = { SK: "PROFILE", termsAcceptedAt: "t", status: "ONBOARDING" };
    expect(computeOnboarding([profile]).nextStep).toBe("products");
    const product = { SK: "PRODUCT#1", active: true };
    expect(computeOnboarding([profile, product]).nextStep).toBe("settings");
    const settings = { SK: "SETTINGS" };
    const on = { whatsappEnabled: true, paymentsRequired: true };
    expect(computeOnboarding([profile, product, settings], on).nextStep).toBe("payments");
    const payments = { SK: "PAYMENTS", status: "CONNECTED" };
    expect(computeOnboarding([profile, product, settings, payments], on).nextStep).toBe("whatsapp");
    const whatsapp = { SK: "WHATSAPP", status: "CONNECTED" };
    expect(computeOnboarding([profile, product, settings, payments, whatsapp], on).nextStep).toBe("done");
  });

  it("skips WhatsApp while the feature is switched off", () => {
    const items = [
      { SK: "PROFILE", termsAcceptedAt: "t", status: "ONBOARDING" },
      { SK: "PRODUCT#1", active: true },
      { SK: "SETTINGS" },
      { SK: "PAYMENTS", status: "CONNECTED" },
    ];
    expect(computeOnboarding(items, { whatsappEnabled: false }).nextStep).toBe("done");
    expect(computeOnboarding(items, { whatsappEnabled: true }).nextStep).toBe("whatsapp");
  });

  it("lets sellers skip Yoco while payments are optional", () => {
    const items = [
      { SK: "PROFILE", termsAcceptedAt: "t", status: "ONBOARDING" },
      { SK: "PRODUCT#1", active: true },
      { SK: "SETTINGS" },
    ];
    const s = computeOnboarding(items, { whatsappEnabled: false });
    expect(s.steps.payments.complete).toBe(false);
    expect(s.nextStep).toBe("done");
    expect(computeOnboarding(items, { whatsappEnabled: true }).nextStep).toBe("whatsapp");
  });

  it("ignores inactive products", () => {
    const s = computeOnboarding([
      { SK: "PROFILE", termsAcceptedAt: "t", status: "ONBOARDING" },
      { SK: "PRODUCT#1", active: false },
    ]);
    expect(s.steps.products.complete).toBe(false);
  });
});

describe("GET /onboarding", () => {
  let db: ReturnType<typeof installFakeDynamo>;
  beforeEach(() => (db = installFakeDynamo()));
  afterEach(() => db.restore());

  it("returns welcome for a seller with no data", async () => {
    const res = await handler(makeEvent("GET /onboarding"));
    expect(res.statusCode).toBe(200);
    expect(body(res)).toMatchObject({ status: "NEW", nextStep: "welcome" });
  });

  it("stores the computed step on the profile", async () => {
    db.put({ PK: "SELLER#seller-a", SK: "PROFILE", termsAcceptedAt: "t", status: "ONBOARDING", onboardingStep: "profile" });
    db.put({ PK: "SELLER#seller-a", SK: "PRODUCT#1", active: true });
    const res = await handler(makeEvent("GET /onboarding"));
    expect(body(res).nextStep).toBe("settings");
    expect(db.get("SELLER#seller-a", "PROFILE")?.onboardingStep).toBe("settings");
  });

  it("marks the seller READY once every required step is done", async () => {
    db.put({ PK: "SELLER#seller-a", SK: "PROFILE", termsAcceptedAt: "t", status: "ONBOARDING" });
    db.put({ PK: "SELLER#seller-a", SK: "PRODUCT#1", active: true });
    db.put({ PK: "SELLER#seller-a", SK: "SETTINGS" });
    const res = await handler(makeEvent("GET /onboarding"));
    expect(body(res)).toMatchObject({ status: "READY", nextStep: "done", steps: { done: { complete: true } } });
    expect(db.get("SELLER#seller-a", "PROFILE")?.status).toBe("READY");
  });

  it("does not mark the seller READY while steps are missing", async () => {
    db.put({ PK: "SELLER#seller-a", SK: "PROFILE", termsAcceptedAt: "t", status: "ONBOARDING" });
    const res = await handler(makeEvent("GET /onboarding"));
    expect(body(res).status).toBe("ONBOARDING");
    expect(db.get("SELLER#seller-a", "PROFILE")?.status).toBe("ONBOARDING");
  });

  it("only touches the caller's own items", async () => {
    db.put({ PK: "SELLER#seller-b", SK: "PROFILE", termsAcceptedAt: "t", status: "ONBOARDING" });
    db.put({ PK: "SELLER#seller-b", SK: "PRODUCT#1", active: true });
    db.put({ PK: "SELLER#seller-b", SK: "SETTINGS" });
    const res = await handler(makeEvent("GET /onboarding"));
    expect(body(res)).toMatchObject({ status: "NEW", nextStep: "welcome" });
    expect(db.get("SELLER#seller-b", "PROFILE")?.status).toBe("ONBOARDING");
  });
});
