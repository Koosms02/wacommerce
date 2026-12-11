import { describe, expect, it } from "vitest";
import { centsToRandInput, formatRand, randToCents } from "../src";

describe("randToCents", () => {
  it.each([
    ["45", 4500],
    ["45.5", 4550],
    ["45.50", 4550],
    ["R45,50", 4550],
    ["r 1 250.00", 125000],
    ["0.99", 99],
    ["0", 0],
  ])("%s -> %i", (input, cents) => {
    expect(randToCents(input)).toBe(cents);
  });

  it.each(["", "abc", "-5", "1.234", "12.", "1e3"])("rejects %s", (input) => {
    expect(randToCents(input)).toBeNull();
  });

  it("is exact where float maths is not", () => {
    // 0.29 * 100 = 28.999999999999996 in floating point
    expect(randToCents("0.29")).toBe(29);
  });
});

describe("formatting", () => {
  it("round-trips", () => {
    expect(centsToRandInput(4550)).toBe("45.50");
    expect(randToCents(centsToRandInput(123456))).toBe(123456);
  });
  it("formats for display", () => {
    expect(formatRand(5)).toBe("R0.05");
    expect(formatRand(4550)).toBe("R45.50");
  });
});
