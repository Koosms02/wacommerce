import { json, withHandler } from "../lib/http";

/** GET /health: public liveness check (no auth, no data access). */
export const handler = withHandler(async () =>
  json(200, { ok: true, service: "wacommerce-api", time: new Date().toISOString() }),
);
