import type { APIGatewayProxyEventV2WithJWTAuthorizer } from "aws-lambda";
import type { Role } from "@wacommerce/shared";
import { forbidden, unauthorized } from "./errors";

export type AuthedEvent = APIGatewayProxyEventV2WithJWTAuthorizer;

export interface AuthContext {
  sellerId: string;
  role: Role;
}

type Claims = Record<string, string | number | boolean | string[] | undefined>;

/**
 * Seller IDs become part of DynamoDB keys, S3 paths and Parameter Store names
 * (which allow only letters, digits, "_", ".", "-"), so only that set is accepted.
 * ULIDs and UUIDs pass.
 */
export const SELLER_ID_RE = /^[A-Za-z0-9_.-]{1,128}$/;

/**
 * The ONLY place a handler gets its sellerId: the JWT verified by the API Gateway
 * authorizer. Never read it from the path, query or body.
 * Uses the `sellerId` claim if present, otherwise `sub`.
 */
export function getAuth(event: Pick<AuthedEvent, "requestContext">): AuthContext {
  const claims = (event.requestContext?.authorizer?.jwt?.claims ?? {}) as Claims;
  const raw = claims.sellerId ?? claims.sub;
  if (typeof raw !== "string" || !SELLER_ID_RE.test(raw)) throw unauthorized();
  return { sellerId: raw, role: resolveRole(claims) };
}

/**
 * Phase 1: a missing role claim means "owner" (every seller is a single owner).
 * Any role value other than "owner" is treated as "staff" (least privilege).
 * Tighten here, in one place, when staff accounts arrive.
 */
export function resolveRole(claims: Claims): Role {
  const role = claims.role;
  if (role === undefined || role === "") return "owner";
  return role === "owner" ? "owner" : "staff";
}

/** Owner-only actions: connect Yoco, connect WhatsApp, change the display name. */
export function requireOwner(auth: AuthContext): void {
  if (auth.role !== "owner") throw forbidden();
}
