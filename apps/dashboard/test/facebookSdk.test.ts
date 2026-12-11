import { describe, expect, it } from "vitest";
import { parseSignupMessage } from "@/lib/facebookSdk";

const msg = (origin: string, data: unknown) => ({ origin, data: JSON.stringify(data) }) as MessageEvent;

describe("parseSignupMessage", () => {
  it("reads a v4 FINISH payload", () => {
    expect(
      parseSignupMessage(
        msg("https://www.facebook.com", {
          type: "WA_EMBEDDED_SIGNUP",
          event: "FINISH",
          data: { phone_number_id: "222", waba_id: "111", business_id: "9" },
        }),
      ),
    ).toEqual({ kind: "finish", wabaId: "111", phoneNumberId: "222" });
  });

  it("reads a v5 payload with messaging_account_ids", () => {
    expect(
      parseSignupMessage(
        msg("https://web.facebook.com", {
          type: "WA_EMBEDDED_SIGNUP",
          event: "FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING",
          data: { phone_number_id: "222", messaging_account_ids: ["333"] },
        }),
      ),
    ).toEqual({ kind: "finish", wabaId: "333", phoneNumberId: "222" });
  });

  it("reads cancel and error events", () => {
    expect(parseSignupMessage(msg("https://www.facebook.com", { type: "WA_EMBEDDED_SIGNUP", event: "CANCEL", data: { current_step: "PHONE_NUMBER_SETUP" } }))).toEqual({
      kind: "cancel",
      step: "PHONE_NUMBER_SETUP",
    });
    expect(parseSignupMessage(msg("https://www.facebook.com", { type: "WA_EMBEDDED_SIGNUP", event: "ERROR", data: { error_message: "x" } }))).toEqual({
      kind: "error",
      message: "x",
    });
  });

  it("ignores other origins, look-alike hosts and other messages", () => {
    const finish = { type: "WA_EMBEDDED_SIGNUP", event: "FINISH", data: { phone_number_id: "1", waba_id: "2" } };
    expect(parseSignupMessage(msg("https://evil.com", finish))).toBeNull();
    expect(parseSignupMessage(msg("https://notfacebook.com", finish))).toBeNull();
    expect(parseSignupMessage(msg("https://facebook.com.evil.com", finish))).toBeNull();
    expect(parseSignupMessage(msg("https://www.facebook.com", { type: "OTHER" }))).toBeNull();
    expect(parseSignupMessage({ origin: "https://www.facebook.com", data: "not json" } as MessageEvent)).toBeNull();
  });
});
