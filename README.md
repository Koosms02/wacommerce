# WhatsApp seller platform: Phase 1 (seller onboarding)

A Next.js dashboard and serverless API that South African sellers use to set up
an AI sales assistant on their own WhatsApp number. Phase 1 covers seller onboarding only.
The full build brief is in [claude.md](claude.md).

## Repository layout

```
apps/dashboard/      Next.js (App Router) dashboard, hosted on AWS Amplify
services/api/        Lambda handlers (TypeScript, bundled with esbuild)
packages/shared/     zod schemas, types and constants shared by dashboard and API
template.yaml        SAM template: DynamoDB, S3, HTTP API + JWT authorizer, Lambdas (af-south-1)
budget.yaml          USD 10 monthly AWS Budget alarm (us-east-1, see below)
samconfig.toml       sam deploy settings
amplify.yml          Amplify Hosting build spec
```

npm workspaces. Run every command from the repo root.

## Prerequisites

- Node.js 22 or later, npm 10 or later
- AWS CLI v2, signed in to the target account
- AWS SAM CLI
- The **af-south-1 (Cape Town)** region enabled on the account (it is opt-in)

## Local development

```bash
npm install
cp apps/dashboard/.env.example apps/dashboard/.env.local
npm run dev:api      # local API on http://localhost:4000 (in-memory data, fake sign-in)
npm run dev          # dashboard on http://localhost:3000
npm test             # vitest in every workspace
npm run typecheck
npm run lint
```

For local work, set these in `apps/dashboard/.env.local`:

```
NEXT_PUBLIC_API_BASE_URL=http://localhost:4000
NEXT_PUBLIC_AUTH_LOGIN_URL=http://localhost:4000/login
```

`npm run dev:api` (`services/api/dev/server.ts`) runs the real Lambda handlers against an
in-memory table and serves a **fake sign-in page that issues unsigned tokens**. It is for local
development only and is never deployed. Data is lost when it stops. Use a different seller ID on the
sign-in page to see another seller's (empty) account.

It also stands in for S3 (uploads are kept in memory and served from `/dev-s3/`) and runs the
import worker in-process. Product import uses a **sample extractor** unless you set
`OPENAI_API_KEY` and `OPENAI_MODEL` in your shell before `npm run dev:api`, in which case the real
OpenAI API reads your files. Yoco keys are accepted if well formed, unless they contain `invalid`
(rejected) or `down` (Yoco unreachable). Meta is faked too: run `FEATURE_WHATSAPP_CONNECT=true npm run dev:api`
and connect with `{"code":"dev-code","wabaId":"1111111111","phoneNumberId":"2222222222"}` (with curl;
the real Embedded Signup popup needs a live Meta app).

## Environment variables

### Backend (set by `template.yaml` parameters, passed to every Lambda)

| Variable | Template parameter | Description |
| --- | --- | --- |
| `TABLE_NAME` | (created) | DynamoDB single table `AppTable` |
| `UPLOAD_BUCKET` | (created) | Private S3 bucket for uploads |
| `AUTH_ISSUER` | `AuthIssuer` | JWT `iss`. API Gateway loads `<issuer>/.well-known/openid-configuration` to find the JWKS |
| `AUTH_AUDIENCE` | `AuthAudience` | Accepted JWT `aud` values (comma separated) |
| `AUTH_JWKS_URL` | `AuthJwksUrl` | JWKS URL of the auth service; must match `jwks_uri` in the discovery document |
| `OPENAI_MODEL` | `OpenAiModel` | OpenAI model for product import (vision + structured outputs). Not GPT-3.5 |
| `OPENAI_KEY_PARAM` | `OpenAiKeyParam` | SSM SecureString name for the OpenAI key (default `/app/openai-api-key`) |
| `META_APP_ID` | `MetaAppId` | Meta app ID for WhatsApp Embedded Signup |
| `META_APP_SECRET_PARAM` | `MetaAppSecretParam` | SSM SecureString name for the Meta app secret (default `/app/meta-app-secret`) |
| `META_GRAPH_VERSION` | `MetaGraphVersion` | Graph API version, `v27.0` at the time of writing |
| `FEATURE_WHATSAPP_CONNECT` | `WhatsAppConnectEnabled` | `true`/`false`, mirrors the dashboard flag. While `false` the WhatsApp step is optional and connect is refused |
| `DASHBOARD_ORIGINS` | `DashboardOrigins` | Allowed CORS origins (comma separated). Used by the API and the S3 bucket |

See `services/api/.env.example`.

### Frontend (`apps/dashboard/.env.local`, and Amplify environment variables)

| Variable | Description |
| --- | --- |
| `NEXT_PUBLIC_API_BASE_URL` | `ApiUrl` output of the SAM stack |
| `NEXT_PUBLIC_AUTH_LOGIN_URL` | Login page of the auth service |
| `NEXT_PUBLIC_META_APP_ID` | Meta app ID |
| `NEXT_PUBLIC_META_ES_CONFIG_ID` | Embedded Signup configuration ID |
| `NEXT_PUBLIC_FEATURE_WHATSAPP_CONNECT` | `true` turns on the WhatsApp connect step. Keep `false` until Meta approves us as a Tech Provider. Set the API's `WhatsAppConnectEnabled` to the same value |
| `NEXT_PUBLIC_META_GRAPH_VERSION` | Graph API version for the Facebook JS SDK (`FB.init`), same as `META_GRAPH_VERSION` |

See `apps/dashboard/.env.example`.

## Auth service requirements

We do not use Cognito. Our own auth service issues the access tokens, and the
API Gateway HTTP API **JWT authorizer** validates them. The auth service must:

1. Sign tokens with **RS256**. API Gateway JWT authorizers support RSA signatures, so ES256 tokens are rejected.
2. Serve an OpenID discovery document at `<AuthIssuer>/.well-known/openid-configuration`
   whose `jwks_uri` points to the public JWKS (`AuthJwksUrl`). API Gateway reads the keys from there;
   it has no setting for a JWKS URL on its own.
3. Put `iss` = `AuthIssuer`, `aud` = one of `AuthAudience`, `sub` = the seller ID (or a `sellerId` claim),
   optionally `role` (`owner` or `staff`, missing means `owner`), and `exp` in each token.
   Seller IDs may only contain letters, digits, `_`, `.` and `-` (max 128), because they become part of
   DynamoDB keys, S3 paths and Parameter Store names. ULIDs and UUIDs work; IDs like `auth0|123` do not.

### Sign-in flow (dashboard <-> auth service)

1. Any dashboard page without a valid session redirects to `/auth/login?returnTo=<path>`.
2. `/auth/login` redirects to `NEXT_PUBLIC_AUTH_LOGIN_URL` with
   `redirect_uri=<dashboard>/auth/callback`, `state=<random>` and `response_mode=form_post`.
3. After sign-in the auth service **POSTs an HTML form** (`application/x-www-form-urlencoded`) to
   `redirect_uri` with `access_token`, `state` (unchanged) and optionally `expires_in` (seconds).
   A form POST keeps the token out of URLs and server logs.
4. `/auth/callback` checks `state`, stores the token in an `httpOnly; Secure; SameSite=Lax` cookie
   (max 12 hours) and continues to `returnTo`.
5. The browser calls the API only through `/api/proxy/*`, which adds `Authorization: Bearer <token>`.
   A `401` from the API clears the cookie and the dashboard sends the seller to sign in again.
   `POST /auth/logout` clears the cookie.

If your auth service works differently (for example an authorization code to exchange), only
`app/auth/login/route.ts` and `app/auth/callback/route.ts` need to change.

## Sign-in service (`services/auth`, `auth.yaml`)

Our own auth service, deployed as its own stack (`wacommerce-auth`) **before** the API.
Sellers sign in with an **email code**: they type their email, get a 6-digit code from Amazon SES,
type it in, and the service POSTs the token back to the dashboard. Sign-up and sign-in are the same flow.

| Piece | What it does |
| --- | --- |
| One Lambda, plain HTML pages | `/login` (email form), `POST /login` (send code), `POST /login/verify` (check code, post token back) |
| `/.well-known/openid-configuration`, `/.well-known/jwks.json` | Discovery and public key for the API Gateway JWT authorizer |
| KMS RSA key (`alias/wacommerce-auth-signing`) | Signs RS256 tokens. The private key never leaves KMS (about USD 1/month) |
| `AuthTable` (DynamoDB) | `EMAIL#<email>` / `USER` (stable `userId`, a ULID, used as `sub` = seller ID) and `EMAIL#<email>` / `CODE` (hashed code, TTL) |

Tokens: `iss` = the service's own URL, `aud` = `TokenAudience`, `sub` = `userId`, `email`, `exp` = 12 hours. No `role` claim (means `owner`).

Limits: codes expire after 10 minutes and work once; 5 tries per code; one code per minute and 5 per hour
per email; the API is throttled to 10 requests/second. Tokens are only ever posted to an exact URL in
`AllowedRedirectUris`. Codes and email addresses are never logged.

Local development does not need this service: `npm run dev:api` has its own fake sign-in page.

**Testing shortcut (skip the email code against the deployed stacks):** `npm run dev:token [sellerId]`
signs a real 12-hour token with the KMS key (uses your AWS login, profile `developer_afri`) and saves it in
`apps/dashboard/.env.local` as `DEV_ACCESS_TOKEN`. With `npm run dev`, "Sign in" then uses it directly.
Only `next dev` reads it; production builds ignore it. Run it again when the token expires, or with another
seller ID to test a second seller. Never set `DEV_ACCESS_TOKEN` in Amplify.

### Deploying the sign-in service

1. **Verify a sender address in SES** (af-south-1), for example your own email for now:

   ```bash
   aws sesv2 create-email-identity --email-identity you@example.com --region af-south-1
   ```

   Click the link in the email AWS sends. While the account is in the **SES sandbox**, codes can only be
   sent to verified addresses too, so verify every test seller's email the same way. Before real sellers
   sign up, request production access in the SES console (Account dashboard, "Request production access").
   For production, verify a domain (with DKIM) instead of a single address.

2. **Fill in the `[auth]` section of `samconfig.toml`**: `FromEmail` (the verified address) and
   `AllowedRedirectUris` (`<dashboard origin>/auth/callback`, one per dashboard, comma separated).

3. **Deploy**: `npm run deploy:auth` (= build the bundle, then `sam deploy --config-env auth`).

4. **Copy the outputs**: `AuthIssuer` and `AuthJwksUrl` go into the API's `samconfig.toml` section;
   `AuthLoginUrl` becomes the dashboard's `NEXT_PUBLIC_AUTH_LOGIN_URL`.
   Check: `curl <AuthIssuer>/.well-known/openid-configuration`.

Moving to a custom domain later: set the `ISSUER` env var to the new URL and update the API's
`AuthIssuer`/`AuthJwksUrl`. Existing tokens stop working, so sellers sign in again.

## Deploying the API (SAM)

1. **Create the secrets in Parameter Store** (af-south-1). CloudFormation cannot create SecureStrings,
   so do this once by hand:

   ```bash
   aws ssm put-parameter --region af-south-1 --type SecureString \
     --name /app/openai-api-key --value "<openai key>"
   aws ssm put-parameter --region af-south-1 --type SecureString \
     --name /app/meta-app-secret --value "<meta app secret>"
   ```

2. **Fill in `samconfig.toml`**: replace the placeholder `parameter_overrides`
   (`AuthIssuer` and `AuthJwksUrl` from the sign-in stack's outputs, `AuthAudience`, `OpenAiModel`, `MetaGraphVersion`, `DashboardOrigins`,
   and later `MetaAppId`).

3. **Build and deploy**:

   ```bash
   npm ci
   npm run deploy:api      # = npm run build:api && sam deploy
   ```

   The handlers are bundled by `services/api/scripts/build.mjs` into `services/api/dist/<handler>/`,
   which is what `template.yaml` points at. **Do not run `sam build`**; `sam deploy` uploads the bundles directly.

4. Check the stack outputs and test: `curl <ApiUrl>/health` should return `{"ok":true,...}`.
   Every other route requires a valid JWT.

### Budget alarm (one-off)

CloudFormation does not offer `AWS::Budgets::Budget` in af-south-1, so the USD 10 monthly
budget alarm is a separate tiny stack in us-east-1. Budgets cover the whole account, in every region.
Set your email in the `[budget]` section of `samconfig.toml`, then run:

```bash
sam deploy --config-env budget
```

You get an email at 80% of actual spend and when the forecast passes USD 10.

## Deploying the dashboard (Amplify Hosting)

Amplify Hosting is not offered in af-south-1, so the dashboard is hosted in **eu-west-1 (Ireland)**.
Only the sign-in hand-off and the API pass-through run there; the API, data and secrets stay in
af-south-1, and static pages are served from CloudFront edge locations.

1. In the Amplify console (region eu-west-1), create an app from this repository and branch.
2. Amplify detects the monorepo from `amplify.yml`. Set the environment variable
   `AMPLIFY_MONOREPO_APP_ROOT=apps/dashboard`.
3. Add every `NEXT_PUBLIC_*` variable from the table above.
4. Deploy, then add the Amplify domain to `DashboardOrigins` (API) and
   `https://<amplify-domain>/auth/callback` to `AllowedRedirectUris` (sign-in service) in
   `samconfig.toml`, and run `npm run deploy:api` and `npm run deploy:auth`.
5. `NEXT_PUBLIC_*` values are baked in at build time: redeploy in Amplify after changing them.
   Never set `DEV_ACCESS_TOKEN` or `DEV_TUNNEL_HOST` in Amplify.

## API routes (so far)

| Route | Handler | Notes |
| --- | --- | --- |
| `GET /health` | `health.ts` | Public |
| `GET /onboarding` | `onboarding.ts` | Step completion and `nextStep` |
| `GET` / `PUT /seller/profile` | `seller.ts` | First `PUT` needs `termsAccepted: true` and creates the seller |
| `GET` / `PUT /seller/settings` | `seller.ts` | Needs a profile first (`409 PROFILE_REQUIRED`) |
| `POST /uploads` | `uploads.ts` | `{files:[{name, contentType, size}]}` -> presigned PUT URLs under `sellers/<id>/uploads/`. JPG, PNG, WebP, PDF; max 5 MB each (type and size are signed into the URL); max 10 files |
| `GET` / `POST /products` | `products.ts` | List active products (with short-lived photo URLs) / create |
| `PUT` / `DELETE /products/{productId}` | `products.ts` | Update / delete (sets `active: false`) |
| `POST /products/imports` | `productImports.ts` | `{sourceKeys[]}` -> `202 {importId}`; starts `importProductsWorker` asynchronously |
| `GET /products/imports/{importId}` | `productImports.ts` | `status` (`PENDING`, `PROCESSING`, `DONE`, `FAILED`) and `draftProducts` |
| `POST /products/imports/{importId}/confirm` | `productImports.ts` | `{products: [...]}` -> saves products; only once per import (`409` after) |
| `GET /seller/payments` | `payments.ts` | Yoco status and mode (`test`/`live`); never the key |
| `PUT /seller/payments/yoco` | `payments.ts` | Owner only. `{secretKey}` -> verified with Yoco, stored in Parameter Store |
| `GET /seller/whatsapp` | `whatsapp.ts` | Connection, display name and review status, quality rating, business profile (refreshed from Meta) |
| `POST /seller/whatsapp/connect` | `whatsapp.ts` | Owner only, feature flag. `{code, wabaId, phoneNumberId}` from Embedded Signup |
| `PUT /seller/whatsapp/profile` | `whatsapp.ts` | About, description, address, email, websites (max 2), vertical, profile photo (`profilePhotoKey` from `/uploads`) |
| `POST /seller/whatsapp/display-name` | `whatsapp.ts` | Owner only. `{displayName}` submitted for Meta review |

Errors are JSON `{"error": {"code", "message", "fields"?}}`; validation errors are `400` with `fields`.
`sellerId` always comes from the verified token (`services/api/src/lib/auth.ts`), and every DynamoDB
key is built from it in `services/api/src/lib/db.ts`.

## Product import (AI)

1. The dashboard shrinks photos in the browser (max 2000 px JPEG), gets presigned URLs from
   `POST /uploads` and uploads straight to S3.
2. `POST /products/imports` checks every key is in the seller's own uploads folder, saves an
   `IMPORT` item (`PENDING`, expires after 7 days) and invokes the worker asynchronously.
3. `importProductsWorker` (120 s timeout, no automatic retries) loads the files and calls
   `llm.extractProducts()` in `services/api/src/lib/llm.ts`, the only file that talks to OpenAI.
   It uses the Responses API with a strict JSON schema; images go as base64 data URLs, PDFs as files.
   The model comes from `OPENAI_MODEL`, the key from Parameter Store (`OPENAI_KEY_PARAM`).
   Prices come back as integer cents; a price that is not shown is `null` and never guessed.
4. The dashboard polls every 2 seconds, shows the drafts as editable cards (missing prices are
   highlighted) and confirms them.

The model must accept images and PDF input and support structured outputs.

## Yoco keys

- `PUT /seller/payments/yoco` checks the format (`sk_test_...` / `sk_live_...`), then verifies the key with
  a read-only call to Yoco (`GET https://payments.yoco.com/api/webhooks`; `401`/`403` = rejected).
- The key is written straight to Parameter Store as a SecureString at
  `/app/sellers/<sellerId>/yoco-secret-key`. DynamoDB stores only that name, the mode and the status.
- The payments Lambda may only **write** those parameters, never read them. Later phases that create
  payment links get read access in their own function.
- Responses and logs never contain the key (covered by tests).
- Parameter Store standard tier: free up to 10,000 parameters per account and region.

## WhatsApp (Meta Embedded Signup)

Checked against Meta's documentation on 2026-12-10 (Embedded Signup **v4**, Graph API **v27.0**).

Dashboard: loads the Facebook JS SDK, calls `FB.login` with `config_id`, `response_type: "code"`,
`override_default_response_type: true` and `extras: { setup: {} }`, and listens for the
`WA_EMBEDDED_SIGNUP` `message` event (facebook.com origins only) for `waba_id` and `phone_number_id`.
The code is valid for 5 minutes.

`POST /seller/whatsapp/connect`:
1. Refuses a number already connected to another seller (GSI1 `PHONE#<id>`).
2. Exchanges the code at `GET /oauth/access_token` (client_id, client_secret from Parameter Store, code).
3. Checks the phone number belongs to that WABA (`GET /<WABA_ID>/phone_numbers`), because the IDs come from the browser.
4. Stores the token at `/app/sellers/<id>/meta-token`.
5. `POST /<WABA_ID>/subscribed_apps`.
6. `POST /<PHONE_NUMBER_ID>/register` with a random 6-digit PIN stored at `/app/sellers/<id>/whatsapp-pin`.
   Meta allows 10 registrations per number per 72 hours.
7. Reads `verified_name`, `name_status`, `display_phone_number`, `quality_rating` and saves the `WHATSAPP`
   item with `GSI1PK = PHONE#<phoneNumberId>`, `GSI1SK = SELLER#<id>`.

Display names: `POST /<PHONE_NUMBER_ID>?new_display_name=...`, review status from `new_name_status`.
Meta requires the number to be registered again within 14 days of approval; `GET /seller/whatsapp`
does this automatically once it sees the approved name.

Profile photos use Meta's Resumable Upload API (`POST /<APP_ID>/uploads`, then `POST /upload:<id>`)
with the seller's business token. Meta's guide mentions a user access token, so test this with the
test business first.

Until Meta approves us as a Tech Provider, Embedded Signup only works for our own test business:
keep `NEXT_PUBLIC_FEATURE_WHATSAPP_CONNECT=false` and `WhatsAppConnectEnabled=false`. The dashboard then
shows "WhatsApp connection opens soon; you can still finish setup" and onboarding completes without it.

Embedded Signup **v5** (newer) renames `waba_id` to `messaging_account_ids` and turns on onboarding of
numbers already in the WhatsApp Business app ("coexistence") by default. The dashboard already reads both
payload shapes; switching to v5 and supporting coexistence is a later decision.

## Cost rules

No VPC for Lambdas, no NAT Gateway, on-demand DynamoDB only, no OpenSearch, no Bedrock Knowledge Base.
Log groups keep logs for 14 days. Lambdas run on arm64.
