import type { z } from "zod";
import { zodFieldErrors } from "@wacommerce/shared";

/** Throw from handlers; `withHandler` turns it into a JSON error response. */
export class HttpError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly fields?: Record<string, string>,
  ) {
    super(message);
    this.name = "HttpError";
  }
}

export const badRequest = (message: string, fields?: Record<string, string>) =>
  new HttpError(400, "BAD_REQUEST", message, fields);

export const validationError = (error: z.ZodError) =>
  new HttpError(400, "VALIDATION_FAILED", "Some fields need attention", zodFieldErrors(error));

export const unauthorized = (message = "Sign in again") =>
  new HttpError(401, "UNAUTHORIZED", message);

export const forbidden = (message = "Only the business owner can do this") =>
  new HttpError(403, "FORBIDDEN", message);

export const notFound = (message = "Not found") => new HttpError(404, "NOT_FOUND", message);

export const conflict = (message: string) => new HttpError(409, "CONFLICT", message);
