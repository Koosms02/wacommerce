import { GetParameterCommand, SSMClient } from "@aws-sdk/client-ssm";

let client: SSMClient | undefined;
let cached: { value: string | null; at: number } | undefined;
const TTL_MS = 5 * 60 * 1000;

/**
 * TESTING ONLY. Emails listed in TEST_LOGIN_EMAILS sign in with a fixed 6-digit code kept in
 * Parameter Store (TEST_CODE_PARAM), and no email is sent. Leave TEST_LOGIN_EMAILS empty in
 * production. The usual limits still apply (5 tries per code, 5 codes per hour).
 */
export const testLogin = {
  isTestEmail(email: string): boolean {
    const list = (process.env.TEST_LOGIN_EMAILS ?? "")
      .split(",")
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
    return list.includes(email.toLowerCase());
  },

  /** The fixed code, or null when test sign-in is not set up. Never log it. */
  async code(): Promise<string | null> {
    const name = process.env.TEST_CODE_PARAM;
    if (!name) return null;
    if (cached && Date.now() - cached.at < TTL_MS) return cached.value;
    client ??= new SSMClient({});
    let value: string | null = null;
    try {
      const res = await client.send(new GetParameterCommand({ Name: name, WithDecryption: true }));
      value = res.Parameter?.Value?.trim() ?? null;
    } catch (err) {
      console.warn(JSON.stringify({ event: "test_code_unavailable", error: (err as Error)?.name }));
    }
    if (value && !/^[0-9]{6}$/.test(value)) value = null;
    cached = { value, at: Date.now() };
    return value;
  },

  /** For tests. */
  reset() {
    cached = undefined;
  },
};
