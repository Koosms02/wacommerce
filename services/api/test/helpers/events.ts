import type { AuthedEvent } from "../../src/lib/auth";

interface EventOptions {
  sellerId?: string;
  claims?: Record<string, string>;
  body?: unknown;
  pathParameters?: Record<string, string>;
}

/** Builds an HTTP API v2 event as delivered after the JWT authorizer verified the token. */
export function makeEvent(routeKey: string, opts: EventOptions = {}): AuthedEvent {
  const [method, path] = routeKey.split(" ");
  const claims = opts.claims ?? { sub: opts.sellerId ?? "seller-a" };
  return {
    version: "2.0",
    routeKey,
    rawPath: path,
    rawQueryString: "",
    headers: { "content-type": "application/json" },
    pathParameters: opts.pathParameters,
    body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
    isBase64Encoded: false,
    requestContext: {
      accountId: "123456789012",
      apiId: "api",
      domainName: "example.com",
      domainPrefix: "example",
      http: { method, path, protocol: "HTTP/1.1", sourceIp: "127.0.0.1", userAgent: "vitest" },
      requestId: "req-1",
      routeKey,
      stage: "$default",
      time: "",
      timeEpoch: 0,
      authorizer: { principalId: "", integrationLatency: 0, jwt: { claims, scopes: [] } },
    },
  } as AuthedEvent;
}

export const body = (res: { body?: string }) => JSON.parse(res.body ?? "null");

export const validProfile = {
  businessName: "Thandi's Bakes",
  category: "food_bakery",
  area: "Soweto, Johannesburg",
  description: "Fresh cakes and vetkoek",
  email: "thandi@example.co.za",
  website: "",
  languages: ["en", "zu"],
};

export const validSettings = {
  tone: "friendly",
  deliveryOptions: [{ name: "Local delivery", feeCents: 5000, areas: ["Soweto"] }],
  collectionAddress: "12 Vilakazi St, Orlando West",
  returnPolicy: "Returns within 7 days if unused",
  openingHours: "Mon-Sat 08:00-17:00",
  handoverRules: "Hand over for custom cake orders",
};
