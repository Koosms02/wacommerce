/**
 * LOCAL DEVELOPMENT ONLY. Never deploy.
 *
 * Runs the real Lambda handlers on http://localhost:4000 against an in-memory
 * table, plus a fake sign-in page at /login that issues an UNSIGNED token.
 * The token is only decoded here, standing in for the API Gateway JWT authorizer.
 *
 *   npm run dev:api
 *
 * Uploads go to an in-memory S3 at /dev-s3/. The import worker runs in-process.
 * The AI is a sample extractor unless OPENAI_API_KEY and OPENAI_MODEL are set in
 * your shell, in which case the real OpenAI API is called.
 * Meta is faked: set FEATURE_WHATSAPP_CONNECT=true in your shell, then connect
 * with code "dev-code", wabaId "1111111111", phoneNumberId "2222222222"
 * (curl, since the real Embedded Signup popup needs a live Meta app).
 * Chats: POST /dev/incoming {"text":"Hi","name":"Thandi","from":"27820000001"} pretends a customer
 * messaged the connected number (2222222222); replies are "sent" and read a few seconds later.
 * Add "media":"image"|"audio"|"video"|"document" to pretend they sent a photo, voice note and so on,
 * or "tap":"<button or row id>" (with "text" as its label) to pretend they tapped a button: "menu:0", "p:<productId>",
 * "add:<productId>", "cart", "checkout", "clear".
 * The assistant answers in-process. Without OPENAI_API_KEY it is a simple keyword bot: hello shows the menu,
 * "2 <product> please" fills the cart, "cart" shows it, "checkout" orders, "person" hands over to you.
 * Yoco keys are kept in memory; any well-formed key is accepted unless it
 * contains "invalid" (rejected) or "down" (Yoco unreachable).
 *   apps/dashboard/.env.local:
 *     NEXT_PUBLIC_API_BASE_URL=http://localhost:4000
 *     NEXT_PUBLIC_AUTH_LOGIN_URL=http://localhost:4000/login
 */
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import OpenAI from "openai";
import type { APIGatewayProxyStructuredResultV2 } from "aws-lambda";
import { doc } from "../src/lib/db";
import { createMemoryDynamo } from "./memoryDynamo";
import { createMemoryStorage } from "./memoryStorage";
import { storage } from "../src/lib/s3";
import { jobs } from "../src/lib/jobs";
import { llm } from "../src/lib/llm";
import { handler as uploads } from "../src/handlers/uploads";
import { handler as products } from "../src/handlers/products";
import { handler as productImports } from "../src/handlers/productImports";
import { handler as importWorker } from "../src/handlers/importProductsWorker";
import { handler as payments } from "../src/handlers/payments";
import { handler as whatsapp } from "../src/handlers/whatsapp";
import { meta, MetaError, type MetaBusinessProfile } from "../src/lib/meta";
import { secrets } from "../src/lib/ssm";
import { yoco } from "../src/lib/yoco";
import { handler as health } from "../src/handlers/health";
import { handler as onboarding } from "../src/handlers/onboarding";
import { handler as seller } from "../src/handlers/seller";
import { handler as chats } from "../src/handlers/chats";
import { handler as assistantWorker } from "../src/handlers/assistantWorker";
import { applyStatus, saveIncoming, type WebhookMessage } from "../src/lib/chats";
import { findSellerIdByPhoneNumberId } from "../src/lib/db";

const PORT = Number(process.env.PORT ?? 4000);
process.env.TABLE_NAME = "LocalTable";
const mem = createMemoryDynamo();
(doc as unknown as { send: unknown }).send = mem.send;

// In-memory S3.
process.env.UPLOAD_BUCKET = "local-bucket";
const S3_PATH = "/dev-s3";
const s3 = createMemoryStorage(`http://localhost:${PORT}${S3_PATH}`);
Object.assign(storage, {
  presignPut: s3.presignPut,
  presignGet: s3.presignGet,
  head: s3.head,
  getBytes: s3.getBytes,
  presignGetStable: s3.presignGet,
  putBytes: async (key: string, bytes: Uint8Array, contentType: string) => void s3.objects.set(key, { contentType, bytes }),
});

// Worker runs in-process, a moment later (like an async Lambda invoke).
jobs.startImport = async (job) => {
  setTimeout(() => void importWorker(job), 500);
};
jobs.startAssistant = async (job) => {
  setTimeout(() => void assistantWorker(job), 100);
};

// Parameter Store and Yoco stand-ins.
const devSecrets = new Map<string, string>();
secrets.put = async (name, value) => void devSecrets.set(name, value);
secrets.get = async (name) => devSecrets.get(name) ?? "";
yoco.verifySecretKey = async (key) => (key.includes("invalid") ? "invalid" : key.includes("down") ? "unavailable" : "valid");

// Meta stand-in.
process.env.META_APP_ID ??= "dev-app";
process.env.META_APP_SECRET_PARAM ??= "/app/meta-app-secret";
devSecrets.set(process.env.META_APP_SECRET_PARAM, "dev-app-secret");
let devProfile: MetaBusinessProfile = { about: "", websites: [] };
let devPendingName: string | undefined;
Object.assign(meta, {
  exchangeCode: async (code: string) => {
    if (code !== "dev-code") throw new MetaError(400, 100, "Invalid verification code");
    return "dev-business-token";
  },
  listPhoneNumberIds: async () => ["2222222222"],
  subscribeApp: async () => {},
  register: async () => {},
  getPhoneNumber: async (id: string) => ({
    id,
    display_phone_number: "+27 82 000 0000",
    verified_name: "Dev Shop",
    name_status: "APPROVED",
    quality_rating: "GREEN",
    new_display_name: devPendingName,
    new_name_status: devPendingName ? "PENDING_REVIEW" : undefined,
  }),
  getBusinessProfile: async () => devProfile,
  updateBusinessProfile: async (_id: string, _t: string, p: MetaBusinessProfile & { profile_picture_handle?: string }) => {
    const { profile_picture_handle, ...rest } = p;
    devProfile = { ...devProfile, ...rest, ...(profile_picture_handle ? { profile_picture_url: "" } : {}) };
  },
  uploadProfilePhoto: async () => "4::dev-handle",
  requestDisplayName: async (_id: string, name: string) => {
    devPendingName = name;
  },
  sendText: async () => {
    const id = `wamid.dev${Date.now()}`;
    // Pretend the customer's phone receives and reads it.
    void findSellerIdByPhoneNumberId("2222222222").then((sellerId) => {
      if (!sellerId) return;
      setTimeout(() => void applyStatus(sellerId, { id, status: "delivered" }), 1500);
      setTimeout(() => void applyStatus(sellerId, { id, status: "read" }), 4000);
    });
    return id;
  },
  markRead: async () => {},
  sendImage: async () => `wamid.devimg${Date.now()}`,
  sendInteractive: async () => `wamid.devint${Date.now()}${Math.random().toString(36).slice(2, 6)}`,
  downloadMedia: async (mediaId: string) => devMedia(mediaId),
});

/** Stand-in files for /dev/incoming media: a drawn photo, a short tone, and placeholders. */
function devMedia(mediaId: string): { bytes: Uint8Array; mimeType: string } | "too_large" {
  const kind = mediaId.split(".")[1];
  if (kind === "big") return "too_large";
  if (kind === "image") {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480"><rect width="640" height="480" fill="#1f6f4a"/><circle cx="320" cy="240" r="120" fill="#f2b33d"/><text x="320" y="420" font-family="sans-serif" font-size="32" fill="#fff" text-anchor="middle">Customer photo</text></svg>`;
    return { bytes: new TextEncoder().encode(svg), mimeType: "image/svg+xml" };
  }
  if (kind === "audio") return { bytes: toneWav(1.5), mimeType: "audio/wav" };
  if (kind === "document") return { bytes: new TextEncoder().encode("Order list\n2x necklace\n"), mimeType: "text/plain" };
  return { bytes: new Uint8Array(16), mimeType: "video/mp4" };
}
function toneWav(seconds: number): Uint8Array {
  const rate = 8000;
  const n = Math.floor(rate * seconds);
  const buf = new DataView(new ArrayBuffer(44 + n));
  const str = (o: number, t: string) => [...t].forEach((c, i) => buf.setUint8(o + i, c.charCodeAt(0)));
  str(0, "RIFF"); buf.setUint32(4, 36 + n, true); str(8, "WAVEfmt "); buf.setUint32(16, 16, true);
  buf.setUint16(20, 1, true); buf.setUint16(22, 1, true); buf.setUint32(24, rate, true); buf.setUint32(28, rate, true);
  buf.setUint16(32, 1, true); buf.setUint16(34, 8, true); str(36, "data"); buf.setUint32(40, n, true);
  for (let i = 0; i < n; i++) buf.setUint8(44 + i, 128 + Math.round(40 * Math.sin((2 * Math.PI * 440 * i) / rate)));
  return new Uint8Array(buf.buffer);
}

// AI: real OpenAI if configured in the shell, otherwise a sample extractor.
if (process.env.OPENAI_API_KEY && process.env.OPENAI_MODEL) {
  llm.setClient(new OpenAI({ apiKey: process.env.OPENAI_API_KEY }));
  console.log(`AI import: OpenAI (${process.env.OPENAI_MODEL})`);
} else {
  llm.extractProducts = async (files) => {
    await new Promise((r) => setTimeout(r, 3000));
    return files.flatMap((f, i) => [
      { name: `Sample product from ${f.name.replace(/^[0-9A-Z]{26}-/, "")}`, priceCents: 4999, variants: [{ name: "Small" }, { name: "Large", priceCents: 6999 }], stock: null, sourceIndex: i },
      { name: "Item with no price shown", description: "The AI never guesses prices.", priceCents: null, variants: [], stock: null, sourceIndex: i },
    ]);
  };
  console.log("AI import: sample extractor (set OPENAI_API_KEY and OPENAI_MODEL to use OpenAI)");
  llm.salesReply = async ({ shop, history }) => {
    await new Promise((r) => setTimeout(r, 1200));
    const said = (history.at(-1)?.text ?? "").toLowerCase();
    const none = { reply: "", showProductIds: [], handover: false, handoverReason: "", show: "none" as const, cartChanges: [], checkout: false };
    if (/\b(person|human|owner)\b/.test(said)) {
      return { ...none, reply: "Sure, the owner will reply soon.", handover: true, handoverReason: "Customer asked for a person" };
    }
    if (/checkout|pay|that's all|done/.test(said)) return { ...none, reply: "Great, placing your order now.", checkout: true };
    if (/\bcart\b/.test(said)) return { ...none, show: "cart" as const };
    const wanted = shop.products.find((p) => said.includes(p.name.toLowerCase().split(" ").at(-1)!));
    const qty = Number(said.match(/\b(\d{1,2})\b/)?.[1] ?? 1);
    if (wanted && /add|want|take|please|\d/.test(said)) {
      return { ...none, reply: `Added ${qty} ${wanted.name} to your cart.`, cartChanges: [{ productId: wanted.id, option: "", quantity: qty }] };
    }
    if (/price|how much|show/.test(said) && wanted) return { ...none, reply: "Here it is:", showProductIds: [wanted.id] };
    return { ...none, reply: `Hi! Welcome to ${shop.businessName}. Tap View menu to choose.`, show: "menu" as const };
  };
}

type Handler = (event: never) => Promise<APIGatewayProxyStructuredResultV2>;
const routes: Record<string, { fn: Handler; auth: boolean }> = {
  "POST /uploads": { fn: uploads as Handler, auth: true },
  "GET /seller/payments": { fn: payments as Handler, auth: true },
  "GET /seller/whatsapp": { fn: whatsapp as Handler, auth: true },
  "POST /seller/whatsapp/connect": { fn: whatsapp as Handler, auth: true },
  "PUT /seller/whatsapp/profile": { fn: whatsapp as Handler, auth: true },
  "POST /seller/whatsapp/display-name": { fn: whatsapp as Handler, auth: true },
  "PUT /seller/payments/yoco": { fn: payments as Handler, auth: true },
  "GET /products": { fn: products as Handler, auth: true },
  "POST /products": { fn: products as Handler, auth: true },
  "PUT /products/{productId}": { fn: products as Handler, auth: true },
  "DELETE /products/{productId}": { fn: products as Handler, auth: true },
  "POST /products/imports": { fn: productImports as Handler, auth: true },
  "GET /products/imports/{importId}": { fn: productImports as Handler, auth: true },
  "POST /products/imports/{importId}/confirm": { fn: productImports as Handler, auth: true },
  "GET /health": { fn: health as Handler, auth: false },
  "GET /chats": { fn: chats as Handler, auth: true },
  "GET /chats/{chatId}/messages": { fn: chats as Handler, auth: true },
  "POST /chats/{chatId}/messages": { fn: chats as Handler, auth: true },
  "PUT /chats/{chatId}/mode": { fn: chats as Handler, auth: true },
  "GET /onboarding": { fn: onboarding as Handler, auth: true },
  "GET /seller/profile": { fn: seller as Handler, auth: true },
  "PUT /seller/profile": { fn: seller as Handler, auth: true },
  "GET /seller/settings": { fn: seller as Handler, auth: true },
  "PUT /seller/settings": { fn: seller as Handler, auth: true },
};

/** Match "METHOD /path" against route templates like "/products/{productId}". */
function matchRoute(method: string, path: string) {
  for (const key of Object.keys(routes)) {
    const [m, template] = key.split(" ");
    if (m !== method) continue;
    const names: string[] = [];
    const re = new RegExp(
      "^" + template.replace(/\{(\w+)\}/g, (_, n) => (names.push(n), "([^/]+)")) + "$",
    );
    const hit = re.exec(path);
    if (hit) {
      const params = Object.fromEntries(names.map((n, i) => [n, decodeURIComponent(hit[i + 1])]));
      return { routeKey: key, route: routes[key], params };
    }
  }
  return null;
}

async function readBytes(req: IncomingMessage) {
  const chunks: Buffer[] = [];
  for await (const c of req) chunks.push(c as Buffer);
  return new Uint8Array(Buffer.concat(chunks));
}

/** The fake S3: browser PUTs to presigned URLs, <img> GETs view URLs. */
async function serveS3(req: IncomingMessage, res: ServerResponse, url: URL) {
  const cors = {
    "access-control-allow-origin": "*",
    "access-control-allow-methods": "PUT, GET",
    "access-control-allow-headers": "content-type",
  };
  const key = url.pathname.slice(S3_PATH.length + 1).split("/").map(decodeURIComponent).join("/");
  if (req.method === "OPTIONS") return void res.writeHead(204, cors).end();
  if (req.method === "PUT") {
    const ok = s3.receivePut(key, req.headers["content-type"] ?? "", await readBytes(req));
    return void res.writeHead(ok ? 200 : 403, cors).end(ok ? "" : "SignatureDoesNotMatch (type or size differs)");
  }
  const obj = s3.objects.get(key);
  if (!obj) return void res.writeHead(404, cors).end();
  res.writeHead(200, { ...cors, "content-type": obj.contentType }).end(Buffer.from(obj.bytes));
}

const b64url = (s: string) => Buffer.from(s).toString("base64url");
const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

function claimsFrom(req: IncomingMessage): Record<string, string> | null {
  const m = /^Bearer (.+)$/.exec(req.headers.authorization ?? "");
  if (!m) return null;
  try {
    const payload = JSON.parse(Buffer.from(m[1].split(".")[1], "base64url").toString());
    if (typeof payload.exp === "number" && payload.exp * 1000 < Date.now()) return null;
    return Object.fromEntries(Object.entries(payload).map(([k, v]) => [k, String(v)]));
  } catch {
    return null;
  }
}

async function readBody(req: IncomingMessage) {
  const chunks: Buffer[] = [];
  for await (const c of req) chunks.push(c as Buffer);
  return Buffer.concat(chunks).toString("utf8");
}

createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", `http://localhost:${PORT}`);

  if (url.pathname.startsWith(`${S3_PATH}/`)) return serveS3(req, res, url);

  // Fake auth service: GET shows a form, POST auto-posts a token back to the dashboard.
  if (url.pathname === "/login") {
    const params = req.method === "POST" ? new URLSearchParams(await readBody(req)) : url.searchParams;
    const redirectUri = params.get("redirect_uri") ?? "";
    const state = params.get("state") ?? "";
    if (!/^http:\/\/localhost(:\d+)?\//.test(redirectUri)) {
      res.writeHead(400).end("redirect_uri must be a localhost URL");
      return;
    }
    res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    if (req.method !== "POST") {
      res.end(`<!doctype html><meta name=viewport content="width=device-width">
<body style="font:16px system-ui;max-width:24rem;margin:3rem auto;padding:0 1rem">
<h1>Local sign-in (dev only)</h1>
<form method=post>
<input type=hidden name=redirect_uri value="${escapeHtml(redirectUri)}">
<input type=hidden name=state value="${escapeHtml(state)}">
<label>Seller ID<br><input name=sub value="dev-seller-1" style="font-size:16px;padding:.6rem;width:100%"></label>
<p><label><input type=checkbox name=staff> Sign in as staff</label></p>
<button style="font-size:16px;padding:.7rem 1.2rem">Sign in</button></form>`);
      return;
    }
    const exp = Math.floor(Date.now() / 1000) + 3600;
    const token = [
      b64url(JSON.stringify({ alg: "none", typ: "JWT" })),
      b64url(JSON.stringify({ sub: params.get("sub") || "dev-seller-1", exp, role: params.get("staff") ? "staff" : "owner" })),
      "dev-unsigned",
    ].join(".");
    res.end(`<!doctype html><body onload="document.forms[0].submit()">
<form method=post action="${escapeHtml(redirectUri)}">
<input type=hidden name=access_token value="${token}">
<input type=hidden name=state value="${escapeHtml(state)}">
<input type=hidden name=expires_in value="3600"><noscript><button>Continue</button></noscript></form>`);
    return;
  }

  // Dev only: pretend a customer messaged the connected WhatsApp number.
  if (url.pathname === "/dev/incoming" && req.method === "POST") {
    const b = JSON.parse((await readBody(req)) || "{}") as { text?: string; name?: string; from?: string; minutesAgo?: number; media?: "image" | "audio" | "video" | "document" | "big"; tap?: string };
    const sellerId = await findSellerIdByPhoneNumberId("2222222222");
    if (!sellerId) return void res.writeHead(409).end("Connect WhatsApp first (dev-code / 1111111111 / 2222222222)");
    const ts = Math.floor(Date.now() / 1000) - Math.round((b.minutesAgo ?? 0) * 60);
    const id = `wamid.in${Date.now()}`;
    const mediaId = `dev.${b.media}.${Date.now()}`;
    const message: WebhookMessage = b.tap
      ? { from: b.from ?? "27820000001", id, timestamp: String(ts), type: "interactive", interactive: { type: "button_reply", button_reply: { id: b.tap, title: b.text ?? b.tap } } }
      : !b.media
      ? { from: b.from ?? "27820000001", id, timestamp: String(ts), type: "text", text: { body: b.text ?? "Hi" } }
      : b.media === "image"
        ? { from: b.from ?? "27820000001", id, timestamp: String(ts), type: "image", image: { id: mediaId, caption: b.text } }
        : b.media === "audio"
          ? { from: b.from ?? "27820000001", id, timestamp: String(ts), type: "audio", audio: { id: mediaId, voice: true } }
          : b.media === "document"
            ? { from: b.from ?? "27820000001", id, timestamp: String(ts), type: "document", document: { id: mediaId, filename: "order-list.txt", caption: b.text } }
            : { from: b.from ?? "27820000001", id, timestamp: String(ts), type: "video", video: { id: mediaId, caption: b.text } };
    const saved = await saveIncoming(sellerId, message, b.name);
    if (saved) await jobs.startAssistant({ sellerId, chatId: saved.chatId, messageId: saved.messageId });
    return void res.writeHead(200).end("ok");
  }

  const match = matchRoute(req.method ?? "GET", url.pathname);
  if (!match) {
    res.writeHead(404, { "content-type": "application/json" }).end('{"message":"Not Found"}');
    return;
  }
  const { routeKey, route, params } = match;
  const claims = claimsFrom(req);
  if (route.auth && !claims) {
    res.writeHead(401, { "content-type": "application/json" }).end('{"message":"Unauthorized"}');
    return;
  }
  const body = await readBody(req);
  const event = {
    version: "2.0",
    routeKey,
    rawPath: url.pathname,
    rawQueryString: url.search.slice(1),
    pathParameters: Object.keys(params).length ? params : undefined,
    headers: req.headers,
    body: body || undefined,
    isBase64Encoded: false,
    requestContext: {
      requestId: crypto.randomUUID(),
      routeKey,
      http: { method: req.method, path: url.pathname },
      authorizer: claims ? { jwt: { claims, scopes: [] } } : undefined,
    },
  };
  const result = await route.fn(event as never);
  res.writeHead(result.statusCode ?? 200, result.headers as Record<string, string>).end(result.body ?? "");
  console.log(`${routeKey} -> ${result.statusCode}`);
}).listen(PORT, () => console.log(`Local API (in-memory, dev only) on http://localhost:${PORT}`));
