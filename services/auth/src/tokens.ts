import { createHash, createPublicKey, randomUUID } from "node:crypto";
import { GetPublicKeyCommand, KMSClient, SignCommand } from "@aws-sdk/client-kms";
import { required } from "./config";

let client: KMSClient | undefined;
const kms = () => (client ??= new KMSClient({}));

/**
 * RS256 signing with a KMS RSA key: the private key never leaves KMS.
 * Tests replace these two functions with a local key.
 */
export const signer = {
  async sign(message: Uint8Array): Promise<Uint8Array> {
    const res = await kms().send(
      new SignCommand({
        KeyId: required("SIGNING_KEY_ID"),
        Message: message,
        MessageType: "RAW",
        SigningAlgorithm: "RSASSA_PKCS1_V1_5_SHA_256",
      }),
    );
    return res.Signature!;
  },
  async publicKeyDer(): Promise<Uint8Array> {
    const res = await kms().send(new GetPublicKeyCommand({ KeyId: required("SIGNING_KEY_ID") }));
    return res.PublicKey!;
  },
};

export interface PublicJwk {
  kty: "RSA";
  n: string;
  e: string;
  kid: string;
  alg: "RS256";
  use: "sig";
}

const b64url = (data: string | Uint8Array) => Buffer.from(data).toString("base64url");

let cachedJwk: Promise<PublicJwk> | undefined;

/** Public key as a JWK. kid is the RFC 7638 thumbprint, so a new key gets a new kid. */
export function publicJwk(): Promise<PublicJwk> {
  cachedJwk ??= (async () => {
    const der = await signer.publicKeyDer();
    const { n, e } = createPublicKey({ key: Buffer.from(der), format: "der", type: "spki" }).export({
      format: "jwk",
    }) as { n: string; e: string };
    const kid = createHash("sha256").update(JSON.stringify({ e, kty: "RSA", n })).digest("base64url");
    return { kty: "RSA", n, e, kid, alg: "RS256", use: "sig" } as const;
  })().catch((err) => {
    cachedJwk = undefined;
    throw err;
  });
  return cachedJwk;
}

/** For tests. */
export function resetKeyCache(): void {
  cachedJwk = undefined;
}

export function discoveryDocument(issuer: string) {
  return {
    issuer,
    jwks_uri: `${issuer}/.well-known/jwks.json`,
    authorization_endpoint: `${issuer}/login`,
    response_types_supported: ["token"],
    response_modes_supported: ["form_post"],
    subject_types_supported: ["public"],
    id_token_signing_alg_values_supported: ["RS256"],
  };
}

export async function issueAccessToken(opts: {
  issuer: string;
  audience: string;
  userId: string;
  email: string;
  ttlSeconds: number;
}): Promise<string> {
  const { kid } = await publicJwk();
  const iat = Math.floor(Date.now() / 1000);
  const header = { alg: "RS256", typ: "JWT", kid };
  const payload = {
    iss: opts.issuer,
    aud: opts.audience,
    sub: opts.userId,
    email: opts.email,
    iat,
    exp: iat + opts.ttlSeconds,
    jti: randomUUID(),
  };
  const input = `${b64url(JSON.stringify(header))}.${b64url(JSON.stringify(payload))}`;
  const signature = await signer.sign(Buffer.from(input));
  return `${input}.${b64url(signature)}`;
}
