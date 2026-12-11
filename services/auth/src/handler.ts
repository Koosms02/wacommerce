import type {
  APIGatewayProxyEventV2 as Event,
  APIGatewayProxyStructuredResultV2 as Result,
} from "aws-lambda";
import { z } from "zod";
import { requestCode, verifyCode } from "./codes";
import { config } from "./config";
import { codePage, emailPage, errorPage, postBackPage, type Flow } from "./pages";
import { discoveryDocument, issueAccessToken, publicJwk } from "./tokens";

/**
 * Seller sign-in service (email code). Routes:
 *   GET  /.well-known/openid-configuration   discovery for the API Gateway JWT authorizer
 *   GET  /.well-known/jwks.json              public signing key
 *   GET  /login?redirect_uri&state&response_mode=form_post   email form
 *   POST /login                              send code, show code form
 *   POST /login/verify                       check code, POST the token back to redirect_uri
 */
export const handler = async (event: Event): Promise<Result> => {
  try {
    return await route(event);
  } catch (err) {
    // Name and status only: SDK messages can contain the email address.
    console.error(
      JSON.stringify({
        level: "error",
        requestId: event.requestContext?.requestId,
        route: event.routeKey,
        error: err instanceof Error ? err.name : "Unknown",
        status: (err as { $metadata?: { httpStatusCode?: number } })?.$metadata?.httpStatusCode,
      }),
    );
    return errorPage(500, "Something went wrong on our side. Please go back and try again.");
  }
};

/** The issuer is this API's own address unless ISSUER is set (for a custom domain later). */
function issuer(event: Event): string {
  return process.env.ISSUER || `https://${event.requestContext.domainName}`;
}

const emailSchema = z.string().trim().toLowerCase().max(254).pipe(z.email());
const codeSchema = z.string().trim().regex(/^\d{6}$/);
const stateSchema = z.string().regex(/^[A-Za-z0-9._~-]{8,200}$/);

/** Only exact, configured redirect URIs: the token must never go anywhere else. */
function parseFlow(get: (name: string) => string | null | undefined): Flow | undefined {
  const redirectUri = get("redirect_uri");
  const state = stateSchema.safeParse(get("state"));
  if (!redirectUri || !config().allowedRedirectUris.includes(redirectUri) || !state.success) return undefined;
  return { redirectUri, state: state.data };
}

function parseForm(event: Event): URLSearchParams {
  const raw = event.isBase64Encoded ? Buffer.from(event.body ?? "", "base64").toString("utf8") : (event.body ?? "");
  return new URLSearchParams(raw);
}

const json = (body: unknown): Result => ({
  statusCode: 200,
  headers: { "content-type": "application/json", "cache-control": "public, max-age=300" },
  body: JSON.stringify(body),
});

const BAD_LINK = "This sign-in link is not valid. Go back to the dashboard and tap Sign in again.";

async function route(event: Event): Promise<Result> {
  switch (event.routeKey) {
    case "GET /.well-known/openid-configuration":
      return json(discoveryDocument(issuer(event)));

    case "GET /.well-known/jwks.json":
      return json({ keys: [await publicJwk()] });

    case "GET /login": {
      const q = event.queryStringParameters ?? {};
      const flow = parseFlow((n) => q[n]);
      if (!flow || (q.response_mode && q.response_mode !== "form_post")) return errorPage(400, BAD_LINK);
      return emailPage(flow);
    }

    case "POST /login": {
      const form = parseForm(event);
      const flow = parseFlow((n) => form.get(n));
      if (!flow) return errorPage(400, BAD_LINK);
      const email = emailSchema.safeParse(form.get("email") ?? "");
      if (!email.success) {
        return emailPage(flow, { email: form.get("email") ?? "", error: "Enter a valid email address.", status: 400 });
      }
      const result = await requestCode(email.data);
      if (result === "undeliverable") {
        console.warn(JSON.stringify({ level: "warn", route: event.routeKey, event: "code_email_rejected" }));
        return emailPage(flow, {
          email: email.data,
          error: "We could not send a code to this email address. Check it, or try another address.",
          status: 400,
        });
      }
      if (result === "limited") {
        return emailPage(flow, {
          email: email.data,
          error: "Too many codes were sent to this email. Wait an hour, then try again.",
          status: 429,
        });
      }
      return codePage(flow, email.data, {
        notice: result === "recently_sent" ? "We sent you a code less than a minute ago. Use that one." : undefined,
      });
    }

    case "POST /login/verify": {
      const form = parseForm(event);
      const flow = parseFlow((n) => form.get(n));
      if (!flow) return errorPage(400, BAD_LINK);
      const email = emailSchema.safeParse(form.get("email") ?? "");
      if (!email.success) return emailPage(flow, { error: "Enter your email address again.", status: 400 });
      const code = codeSchema.safeParse(form.get("code") ?? "");
      if (!code.success) return codePage(flow, email.data, { error: "Enter the 6 digits from the email.", status: 400 });

      const result = await verifyCode(email.data, code.data);
      if (!result.ok) {
        const error =
          result.reason === "wrong"
            ? `That code is not right. You can try ${result.attemptsLeft} more time${result.attemptsLeft === 1 ? "" : "s"}.`
            : result.reason === "too_many"
              ? "Too many wrong tries. Tap “Send a new code”."
              : "That code has expired or was already used. Tap “Send a new code”.";
        return codePage(flow, email.data, { error, status: 400 });
      }

      const { audience, tokenTtlSeconds } = config();
      const accessToken = await issueAccessToken({
        issuer: issuer(event),
        audience,
        userId: result.userId,
        email: email.data,
        ttlSeconds: tokenTtlSeconds,
      });
      return postBackPage(flow, { accessToken, expiresIn: tokenTtlSeconds });
    }

    default:
      return errorPage(404, "Page not found.");
  }
}
