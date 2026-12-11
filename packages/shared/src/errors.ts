import type { z } from "zod";

/** Every API error has this JSON shape. */
export interface ApiErrorBody {
  error: {
    code: string;
    message: string;
    /** Field path (dot separated) to message, for showing next to form fields. */
    fields?: Record<string, string>;
  };
}

/** Flatten zod issues into `{ "deliveryOptions.0.feeCents": "message" }`. */
export function zodFieldErrors(error: z.ZodError): Record<string, string> {
  const fields: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.map(String).join(".") || "_";
    if (!(key in fields)) fields[key] = issue.message;
  }
  return fields;
}
