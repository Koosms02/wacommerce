import { GetParameterCommand, PutParameterCommand, SSMClient } from "@aws-sdk/client-ssm";

const client = new SSMClient({});
const cache = new Map<string, { value: string; at: number }>();
const TTL_MS = 5 * 60 * 1000;

/**
 * Read a SecureString from Parameter Store, cached per Lambda container for 5 minutes.
 * Never log the returned value.
 */
export const secrets = {
  async get(name: string): Promise<string> {
    const hit = cache.get(name);
    if (hit && Date.now() - hit.at < TTL_MS) return hit.value;
    const res = await client.send(new GetParameterCommand({ Name: name, WithDecryption: true }));
    const value = res.Parameter?.Value;
    if (!value) throw new Error(`Parameter ${name} is empty`);
    cache.set(name, { value, at: Date.now() });
    return value;
  },
  /** Store (or replace) a SecureString. Never log the value. */
  async put(name: string, value: string, description?: string): Promise<void> {
    await client.send(
      new PutParameterCommand({ Name: name, Value: value, Type: "SecureString", Overwrite: true, Description: description }),
    );
    cache.set(name, { value, at: Date.now() });
  },
  clearCache() {
    cache.clear();
  },
};
