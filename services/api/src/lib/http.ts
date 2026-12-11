import type {
  APIGatewayProxyEventV2,
  APIGatewayProxyStructuredResultV2,
} from "aws-lambda";
import type { z } from "zod";
import type { ApiErrorBody } from "@wacommerce/shared";
import { HttpError, badRequest, validationError } from "./errors";

export type Result = APIGatewayProxyStructuredResultV2;

const JSON_HEADERS = { "content-type": "application/json" };

export function json(status: number, body: unknown): Result {
  return { statusCode: status, headers: JSON_HEADERS, body: JSON.stringify(body) };
}

export function errorResponse(err: HttpError): Result {
  const body: ApiErrorBody = { error: { code: err.code, message: err.message } };
  if (err.fields) body.error.fields = err.fields;
  return json(err.status, body);
}

/** Parse and validate a JSON body with a zod schema. Throws 400 with field errors. */
export function parseBody<S extends z.ZodType>(
  event: { body?: string; isBase64Encoded?: boolean },
  schema: S,
): z.infer<S> {
  let raw: unknown;
  try {
    const text = event.isBase64Encoded
      ? Buffer.from(event.body ?? "", "base64").toString("utf8")
      : (event.body ?? "");
    raw = text ? JSON.parse(text) : {};
  } catch {
    throw badRequest("Request body must be valid JSON");
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) throw validationError(parsed.error);
  return parsed.data;
}

/**
 * Wraps a handler: converts HttpError to JSON errors and hides unexpected errors.
 * Logs only the error name/message and request id, never the request body or headers
 * (they can contain tokens and secrets).
 */
export function withHandler<E = APIGatewayProxyEventV2>(
  fn: (event: E) => Promise<Result>,
): (event: E) => Promise<Result> {
  return async (event) => {
    try {
      return await fn(event);
    } catch (err) {
      if (err instanceof HttpError) return errorResponse(err);
      const requestId = (event as { requestContext?: { requestId?: string } })
        ?.requestContext?.requestId;
      console.error(
        JSON.stringify({
          level: "error",
          requestId,
          error: err instanceof Error ? err.name : "Unknown",
          message: err instanceof Error ? err.message : undefined,
        }),
      );
      return errorResponse(new HttpError(500, "INTERNAL", "Something went wrong. Please try again."));
    }
  };
}
