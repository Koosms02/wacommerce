import { createHash } from "node:crypto";
import type { APIGatewayProxyStructuredResultV2 as Result } from "aws-lambda";

/** The dashboard's sign-in request, carried through every page as hidden fields. */
export interface Flow {
  redirectUri: string;
  state: string;
}

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

const hidden = (name: string, value: string) =>
  `<input type="hidden" name="${name}" value="${esc(value)}">`;

const flowFields = (flow: Flow) => hidden("redirect_uri", flow.redirectUri) + hidden("state", flow.state);

const STYLE = `
*{box-sizing:border-box}
body{margin:0;font:16px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;background:#f6f7f5;color:#1c1f1a}
main{max-width:420px;margin:0 auto;padding:40px 20px}
h1{font-size:24px;line-height:1.25;margin:0 0 8px}
p{margin:0 0 16px;color:#454a42}
label{display:block;font-weight:600;margin:20px 0 6px}
input[type=email],input[type=text]{width:100%;font-size:18px;padding:14px;border:1px solid #b9beb4;border-radius:10px;background:#fff}
input:focus{outline:3px solid #1f7a4d55;border-color:#1f7a4d}
.code{letter-spacing:6px;font-size:24px;text-align:center}
button{display:block;width:100%;min-height:52px;margin-top:20px;font-size:17px;font-weight:600;border:0;border-radius:10px;background:#1f7a4d;color:#fff;cursor:pointer}
button.link{background:none;color:#1f7a4d;min-height:44px;margin-top:8px;text-decoration:underline}
.error{background:#fdecea;color:#8a1c12;border-radius:10px;padding:12px 14px;margin:16px 0}
.notice{background:#e8f3ec;color:#1c4d33;border-radius:10px;padding:12px 14px;margin:16px 0}
a{color:#1f7a4d}
`;

function page(status: number, title: string, body: string, opts: { scriptHash?: string; formTarget?: string } = {}): Result {
  const csp = [
    "default-src 'none'",
    "style-src 'unsafe-inline'",
    opts.scriptHash ? `script-src '${opts.scriptHash}'` : "",
    `form-action 'self'${opts.formTarget ? ` ${opts.formTarget}` : ""}`,
    "frame-ancestors 'none'",
    "base-uri 'none'",
  ]
    .filter(Boolean)
    .join("; ");
  return {
    statusCode: status,
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "no-store",
      "content-security-policy": csp,
      "referrer-policy": "no-referrer",
      "x-content-type-options": "nosniff",
    },
    body:
      `<!doctype html><html lang="en"><head><meta charset="utf-8">` +
      `<meta name="viewport" content="width=device-width,initial-scale=1">` +
      `<meta name="robots" content="noindex">` +
      `<title>${esc(title)}</title><style>${STYLE}</style></head>` +
      `<body><main>${body}</main></body></html>`,
  };
}

const message = (kind: "error" | "notice", text?: string) =>
  text ? `<div class="${kind}" role="${kind === "error" ? "alert" : "status"}">${esc(text)}</div>` : "";

export function emailPage(flow: Flow, opts: { email?: string; error?: string; status?: number } = {}): Result {
  return page(
    opts.status ?? 200,
    "Sign in",
    `<h1>Sign in to your seller dashboard</h1>
<p>Enter your email address. We will email you a 6-digit code. New here? The same steps create your account.</p>
${message("error", opts.error)}
<form method="post" action="/login">
${flowFields(flow)}
<label for="email">Email address</label>
<input id="email" name="email" type="email" inputmode="email" autocomplete="email" required autofocus value="${esc(opts.email ?? "")}">
<button type="submit">Email me a code</button>
</form>`,
  );
}

export function codePage(
  flow: Flow,
  email: string,
  opts: { notice?: string; error?: string; status?: number } = {},
): Result {
  return page(
    opts.status ?? 200,
    "Enter your code",
    `<h1>Check your email</h1>
<p>We sent a 6-digit code to <strong>${esc(email)}</strong>. It expires in 10 minutes. Check your spam folder if you cannot find it.</p>
${message("notice", opts.notice)}${message("error", opts.error)}
<form method="post" action="/login/verify">
${flowFields(flow)}${hidden("email", email)}
<label for="code">6-digit code</label>
<input id="code" class="code" name="code" type="text" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" autocomplete="one-time-code" required autofocus>
<button type="submit">Sign in</button>
</form>
<form method="post" action="/login">
${flowFields(flow)}${hidden("email", email)}
<button type="submit" class="link">Send a new code</button>
</form>
<form method="get" action="/login">
${flowFields(flow)}${hidden("response_mode", "form_post")}
<button type="submit" class="link">Use a different email</button>
</form>`,
  );
}

const POST_BACK_SCRIPT = `document.getElementById("f").submit();`;
const POST_BACK_HASH = `sha256-${createHash("sha256").update(POST_BACK_SCRIPT).digest("base64")}`;

/** Hands the token to the dashboard with a form POST, so it never appears in a URL. */
export function postBackPage(flow: Flow, fields: { accessToken: string; expiresIn: number }): Result {
  return page(
    200,
    "Signing you in",
    `<h1>Signing you in…</h1>
<form id="f" method="post" action="${esc(flow.redirectUri)}">
${hidden("access_token", fields.accessToken)}${hidden("state", flow.state)}${hidden("expires_in", String(fields.expiresIn))}
<noscript><button type="submit">Continue</button></noscript>
</form>
<script>${POST_BACK_SCRIPT}</script>`,
    { scriptHash: POST_BACK_HASH, formTarget: new URL(flow.redirectUri).origin },
  );
}

export function errorPage(status: number, text: string): Result {
  return page(status, "Sign-in problem", `<h1>Sign-in problem</h1><p>${esc(text)}</p>`);
}
