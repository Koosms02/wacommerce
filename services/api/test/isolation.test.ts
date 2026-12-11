import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { handler as seller } from "../src/handlers/seller";
import { handler as onboarding } from "../src/handlers/onboarding";
import { installFakeDynamo } from "./helpers/fakeDynamo";
import { body, makeEvent, validProfile, validSettings } from "./helpers/events";

/**
 * Acceptance criterion: a request with seller A's token can never read or
 * change seller B's items.
 */
describe("seller isolation", () => {
  let db: ReturnType<typeof installFakeDynamo>;
  beforeEach(async () => {
    db = installFakeDynamo();
    // Seller A sets up a profile and settings.
    await seller(makeEvent("PUT /seller/profile", { sellerId: "A", body: { ...validProfile, termsAccepted: true } }));
    await seller(makeEvent("PUT /seller/settings", { sellerId: "A", body: validSettings }));
    db.touchedPks.length = 0;
  });
  afterEach(() => db.restore());

  it("B cannot read A's profile or settings", async () => {
    expect(body(await seller(makeEvent("GET /seller/profile", { sellerId: "B" })))).toEqual({ profile: null });
    expect(body(await seller(makeEvent("GET /seller/settings", { sellerId: "B" })))).toEqual({ settings: null });
    expect(body(await onboarding(makeEvent("GET /onboarding", { sellerId: "B" }))).status).toBe("NEW");
  });

  it("B writing a profile creates B's own and leaves A's unchanged", async () => {
    const aBefore = structuredClone(db.get("SELLER#A", "PROFILE"));
    await seller(
      makeEvent("PUT /seller/profile", {
        sellerId: "B",
        // Attempts to target A through the body are ignored.
        body: { ...validProfile, businessName: "Evil", termsAccepted: true, sellerId: "A", PK: "SELLER#A" },
      }),
    );
    expect(db.get("SELLER#A", "PROFILE")).toEqual(aBefore);
    expect(db.get("SELLER#B", "PROFILE")?.businessName).toBe("Evil");
  });

  it("B cannot write settings onto A by passing A's id in the path", async () => {
    const event = makeEvent("PUT /seller/settings", {
      sellerId: "B",
      body: { ...validSettings, tone: "playful" },
      pathParameters: { sellerId: "A" },
    });
    event.queryStringParameters = { sellerId: "A" };
    const res = await seller(event);
    expect(res.statusCode).toBe(409); // B has no profile yet
    expect(db.get("SELLER#A", "SETTINGS")?.tone).toBe("friendly");
  });

  it("every key B's requests touch starts with SELLER#B", async () => {
    await seller(makeEvent("GET /seller/profile", { sellerId: "B" }));
    await seller(makeEvent("PUT /seller/profile", { sellerId: "B", body: { ...validProfile, termsAccepted: true } }));
    await seller(makeEvent("PUT /seller/settings", { sellerId: "B", body: validSettings }));
    await seller(makeEvent("GET /seller/settings", { sellerId: "B" }));
    await onboarding(makeEvent("GET /onboarding", { sellerId: "B" }));
    expect(db.touchedPks.length).toBeGreaterThan(0);
    expect(db.touchedPks.every((pk) => pk === "SELLER#B")).toBe(true);
  });
});
