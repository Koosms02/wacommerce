import { describe, expect, it } from "vitest";
import { isSessionUsable, safeReturnTo, sessionMaxAge, tokenExpiry } from "@/lib/session";

const jwt = (payload: object) =>
  ["e30", Buffer.from(JSON.stringify(payload)).toString("base64url"), "sig"].join(".");

describe("session helpers", () => {
  it("only allows same-site return paths", () => {
    expect(safeReturnTo("/onboarding/profile?x=1")).toBe("/onboarding/profile?x=1");
    const backslash = String.fromCharCode(92); // "/\evil.com" is treated as "//evil.com" by browsers
    for (const bad of ["https://evil.com", "//evil.com", `/${backslash}evil.com`, "evil", null, ""]) {
      expect(safeReturnTo(bad)).toBe("/onboarding");
    }
  });

  it("reads exp and treats expired tokens as unusable", () => {
    const now = Math.floor(Date.now() / 1000);
    expect(tokenExpiry(jwt({ exp: now + 100 }))).toBe(now + 100);
    expect(isSessionUsable(jwt({ exp: now + 3600 }))).toBe(true);
    expect(isSessionUsable(jwt({ exp: now - 1 }))).toBe(false);
    expect(isSessionUsable(undefined)).toBe(false);
  });

  it("caps the cookie lifetime at 12 hours", () => {
    const now = Math.floor(Date.now() / 1000);
    expect(sessionMaxAge(jwt({ exp: now + 100 * 3600 }))).toBe(12 * 3600);
    expect(sessionMaxAge(jwt({}), "600")).toBe(600);
    expect(sessionMaxAge("garbage")).toBe(3600);
  });
});
