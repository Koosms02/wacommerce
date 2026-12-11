import { describe, expect, it } from "vitest";
import { getAuth, requireOwner, resolveRole } from "../src/lib/auth";
import { HttpError } from "../src/lib/errors";
import { makeEvent } from "./helpers/events";

describe("getAuth", () => {
  it("uses the sub claim as sellerId", () => {
    expect(getAuth(makeEvent("GET /x", { claims: { sub: "abc" } })).sellerId).toBe("abc");
  });

  it("prefers a sellerId claim over sub", () => {
    expect(getAuth(makeEvent("GET /x", { claims: { sub: "user-1", sellerId: "seller-9" } })).sellerId).toBe(
      "seller-9",
    );
  });

  it("rejects missing claims with 401", () => {
    const event = makeEvent("GET /x", { claims: {} });
    expect(() => getAuth(event)).toThrowError(HttpError);
    try {
      getAuth(event);
    } catch (e) {
      expect((e as HttpError).status).toBe(401);
    }
  });

  it("rejects ids that could break out of the key prefix", () => {
    for (const sub of ["a#PRODUCT", "a/b", "has space", "", "auth0|abc", "a:b", "x@y"]) {
      expect(() => getAuth(makeEvent("GET /x", { claims: { sub } }))).toThrowError(HttpError);
    }
  });
});

describe("roles", () => {
  it("defaults to owner when the claim is missing", () => {
    expect(resolveRole({})).toBe("owner");
  });
  it("treats unknown roles as staff", () => {
    expect(resolveRole({ role: "admin" })).toBe("staff");
    expect(resolveRole({ role: "staff" })).toBe("staff");
    expect(resolveRole({ role: "owner" })).toBe("owner");
  });
  it("requireOwner throws 403 for staff", () => {
    expect(() => requireOwner({ sellerId: "a", role: "staff" })).toThrowError(
      expect.objectContaining({ status: 403 }),
    );
    expect(() => requireOwner({ sellerId: "a", role: "owner" })).not.toThrow();
  });
});
