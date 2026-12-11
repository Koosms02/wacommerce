# Phase 1: Seller onboarding dashboard

This is a build brief for Claude Code. Read it fully before writing code. Build in the order given in "Build order" and stop for review at the end of each step.

## 1. What we are building

A platform that gives South African small sellers an AI sales assistant on their own WhatsApp number. Customers chat on WhatsApp, the assistant answers from the seller's catalogue, takes the order and sends a Yoco payment link.

**Phase 1 builds only the seller side:** a Next.js dashboard and serverless API where a seller signs in, completes onboarding and ends with a business profile, products, bot settings, a connected Yoco account and a connected WhatsApp number. The WhatsApp assistant itself, orders, payment webhooks and the chat inbox are later phases.

Target: a new seller finishes onboarding in about 15 minutes, mostly on a phone.

## 2. Fixed decisions (do not change without asking)

| Area | Decision |
| --- | --- |
| Frontend | Next.js (App Router), TypeScript, Tailwind CSS, hosted on AWS Amplify Hosting |
| Backend | AWS Lambda (Node.js, TypeScript) behind API Gateway HTTP API |
| Infrastructure as code | AWS SAM (`template.yaml`) |
| Region | `af-south-1` (Cape Town) |
| Database | One DynamoDB table, on-demand billing, single-table design |
| Files | S3 bucket, private, uploads through presigned URLs |
| Secrets | SSM Parameter Store `SecureString` (OpenAI key, Meta app secret, each seller's Yoco key) |
| Auth | Our own auth service issuing JWTs (RS256 or ES256) with a JWKS URL. **No Cognito.** API Gateway JWT authorizer validates tokens |
| AI | OpenAI API, called only through `services/api/src/lib/llm.ts`. Model name comes from env var `OPENAI_MODEL`; never hardcode a model. Do not use GPT-3.5 (shut down) |
| WhatsApp | Meta Cloud API directly, sellers connect through Meta Embedded Signup. Graph API version from env var `META_GRAPH_VERSION` |
| Payments | Yoco. Each seller connects their own Yoco account (secret key). Platform never holds money |
| Validation | `zod` schemas shared between frontend and backend |
| Tests | `vitest` |

Cost rules: no VPC for Lambdas, no NAT Gateway, no provisioned DynamoDB capacity, no OpenSearch, no Bedrock Knowledge Base. CloudWatch log retention 14 days.

## 3. Repository layout

```
/
├── apps/dashboard/            # Next.js app
├── services/api/              # Lambda handlers
│   ├── src/handlers/          # one file per route group
│   ├── src/lib/               # db.ts, auth.ts, llm.ts, meta.ts, yoco.ts, s3.ts, ssm.ts, errors.ts
│   └── test/
├── packages/shared/           # zod schemas, TypeScript types, constants
├── template.yaml              # SAM template
├── samconfig.toml
└── README.md                  # setup, env vars, deploy steps
```

Use npm workspaces.

## 4. Security rules (non-negotiable)

1. **`sellerId` comes only from the verified JWT** (`sub` claim for now, or `sellerId` claim if present). Never read it from the path, query or body. Every DynamoDB key a handler touches must start with `SELLER#<sellerId from token>`.
2. Roles: token claim `role` is `owner` or `staff`. Only `owner` may connect Yoco, connect WhatsApp or change the display name. Default to `owner` if the claim is missing in phase 1, behind a single helper so it can be tightened later.
3. Never log secrets, tokens, Yoco keys or full customer phone numbers.
4. Yoco keys and Meta business tokens go straight to Parameter Store; DynamoDB stores only the parameter name.
5. Prices are stored as integer cents in ZAR. Never floats.
6. All input validated with zod; return `400` with field errors.
7. CORS allows only the dashboard origin(s) from env var `DASHBOARD_ORIGINS`.

## 5. Data model (single table `AppTable`)

Keys: `PK`, `SK`. GSI1: `GSI1PK`, `GSI1SK`. TTL attribute: `expiresAt`.

| PK | SK | Attributes |
| --- | --- | --- |
| `SELLER#<id>` | `PROFILE` | `businessName`, `category`, `area`, `description`, `email`, `website`, `languages[]`, `onboardingStep`, `status` (`ONBOARDING`, `READY`), `termsAcceptedAt`, `createdAt`, `updatedAt` |
| `SELLER#<id>` | `SETTINGS` | `tone` (`friendly`, `professional`, `playful`), `deliveryOptions[]` (`{name, feeCents, areas}`), `collectionAddress`, `returnPolicy`, `openingHours`, `handoverRules` |
| `SELLER#<id>` | `PAYMENTS` | `provider: "yoco"`, `keyParamName`, `connectedAt`, `status` |
| `SELLER#<id>` | `WHATSAPP` | `wabaId`, `phoneNumberId`, `displayPhoneNumber`, `displayName`, `nameStatus`, `qualityRating`, `tokenParamName`, `connectedAt`, `status` |
| `SELLER#<id>` | `PRODUCT#<productId>` | `name`, `description`, `priceCents`, `variants[]` (`{name, priceCents?}`), `stock` (number or null), `imageKeys[]`, `active`, `createdAt`, `updatedAt` |
| `SELLER#<id>` | `IMPORT#<importId>` | `status` (`PENDING`, `PROCESSING`, `DONE`, `FAILED`), `sourceKeys[]`, `draftProducts[]`, `error`, `expiresAt` (7 days) |

GSI1 is used by later phases: on the `WHATSAPP` item set `GSI1PK = PHONE#<phoneNumberId>`, `GSI1SK = SELLER#<id>`.

IDs: ULIDs.

## 6. API (all routes require a valid JWT)

| Method and path | Purpose |
| --- | --- |
| `GET /onboarding` | Returns each step's completion and the next step |
| `GET /seller/profile`, `PUT /seller/profile` | Read or create/update the profile. First `PUT` creates the seller and requires `termsAccepted: true` |
| `GET /seller/settings`, `PUT /seller/settings` | Bot and delivery settings |
| `POST /uploads` | Body `{files: [{name, contentType}]}`; returns presigned S3 PUT URLs under `sellers/<id>/uploads/`. Images and PDFs only, max 10 MB each, max 10 files |
| `POST /products/imports` | Body `{sourceKeys[]}`; creates an `IMPORT` item and invokes the import worker asynchronously; returns `{importId}` |
| `GET /products/imports/{importId}` | Status and `draftProducts` |
| `POST /products/imports/{importId}/confirm` | Body: the edited list of draft products; writes them as `PRODUCT` items |
| `GET /products`, `POST /products` | List and create |
| `PUT /products/{productId}`, `DELETE /products/{productId}` | Update and delete (delete = set `active: false`) |
| `GET /seller/payments` | Yoco connection status (never return the key) |
| `PUT /seller/payments/yoco` | Body `{secretKey}`; verify the key with a lightweight authenticated Yoco API call, then store it in Parameter Store at `/app/sellers/<id>/yoco-secret-key` |
| `GET /seller/whatsapp` | Connection status, display name and review status, quality rating |
| `POST /seller/whatsapp/connect` | Body `{code, wabaId, phoneNumberId}` from Embedded Signup; see section 8 |
| `PUT /seller/whatsapp/profile` | Update WhatsApp business profile fields (about, description, address, email, websites, vertical, profile photo) |
| `POST /seller/whatsapp/display-name` | Submit a new display name for Meta review |

Errors: JSON `{error: {code, message, fields?}}`.

## 7. Product import (AI)

The import is asynchronous because API Gateway times out after 30 seconds.

1. Dashboard uploads files with presigned URLs, then calls `POST /products/imports`.
2. `importProductsWorker` Lambda (timeout 120 s) loads the files from S3, calls `llm.extractProducts()` and saves `draftProducts` with status `DONE`.
3. Dashboard polls `GET /products/imports/{id}` every 2 seconds, shows the draft list as editable rows, then calls `confirm`.

`llm.extractProducts()` sends images (as base64 or short-lived presigned GET URLs) to an OpenAI vision-capable model with **structured outputs** (JSON schema) matching the zod `DraftProduct` schema: `name`, `description?`, `priceCents`, `variants?`, `stock?`. Instructions: prices in South African rand converted to cents, never invent a price (use `null` and flag it), one item per distinct product.

`llm.ts` exposes only provider-neutral functions (`extractProducts`, later `chat`) so the provider can be swapped to Bedrock later.

## 8. WhatsApp connection (Meta Embedded Signup)

Verify every endpoint and parameter below against Meta's current Cloud API documentation before coding.

Frontend:
- Load the Facebook JavaScript SDK with `NEXT_PUBLIC_META_APP_ID`.
- "Connect WhatsApp" button calls `FB.login` with `config_id = NEXT_PUBLIC_META_ES_CONFIG_ID`, `response_type: 'code'`, `override_default_response_type: true`.
- Listen for the Embedded Signup `message` event to capture `waba_id` and `phone_number_id`.
- Send `{code, wabaId, phoneNumberId}` to `POST /seller/whatsapp/connect`.

Backend `connect` handler:
1. Exchange `code` for a business token through the Graph API OAuth endpoint using the app ID and app secret (from Parameter Store).
2. Store the token in Parameter Store at `/app/sellers/<id>/meta-token`.
3. Subscribe our app to the seller's WABA (`POST /<WABA_ID>/subscribed_apps`).
4. Register the phone number for Cloud API (`POST /<PHONE_NUMBER_ID>/register` with a generated 6-digit PIN, stored in Parameter Store).
5. Read `verified_name`, `name_status`, `display_phone_number` and `quality_rating` and save the `WHATSAPP` item, including GSI1 keys.

Profile updates use `POST /<PHONE_NUMBER_ID>/whatsapp_business_profile`. Display name changes use the phone number's `new_display_name` field and show the review status in the dashboard.

Until Meta approves us as a Tech Provider, Embedded Signup only works for our own test business. Put this step behind the feature flag `NEXT_PUBLIC_FEATURE_WHATSAPP_CONNECT`. When it is off, show "WhatsApp connection opens soon; you can still finish setup" and let onboarding complete without it.

## 9. Dashboard

Mobile-first: most sellers use a phone. Plain English, large tap targets, works on slow connections.

**Auth.** Redirect unauthenticated users to `NEXT_PUBLIC_AUTH_LOGIN_URL`. Keep the access token in an httpOnly, Secure, SameSite=Lax cookie set by a Next.js route handler; the browser never reads it from JavaScript. API calls go through a thin server-side proxy (`/api/proxy/*`) that adds the `Authorization` header. Handle 401 by redirecting to login.

**Onboarding wizard** (`/onboarding`), resumable at the step returned by `GET /onboarding`, with a progress bar:

1. **Welcome and terms.** Short explanation, POPIA notice (customer messages are processed by an AI provider overseas), terms checkbox.
2. **Business profile.** Name, category (select), area, short description, languages (English, isiZulu, isiXhosa, Afrikaans, Sesotho, Setswana, other), email, website.
3. **Products.** Two options: "Upload photos or a price list" (AI import with an editable review table) or "Add products manually". Must end with at least one active product.
4. **Bot settings.** Tone, delivery options with fees, collection address, return policy, opening hours, when to hand over to the owner.
5. **Payments.** Connect Yoco by pasting the secret key, with a short guide on where to find it in the Yoco portal. Show "Connected" afterwards, never the key.
6. **WhatsApp.** Embedded Signup (behind the feature flag), then business profile and display name editing.
7. **Done.** Summary checklist; profile `status` becomes `READY`.

**After onboarding:** a simple app shell with pages `Products`, `Business profile`, `Bot settings`, `Payments`, `WhatsApp`. Orders and Chats appear as disabled "coming soon" items.

## 10. Configuration

Backend env vars (set in `template.yaml` parameters): `TABLE_NAME`, `UPLOAD_BUCKET`, `AUTH_ISSUER`, `AUTH_AUDIENCE`, `AUTH_JWKS_URL` (used by the API Gateway JWT authorizer), `OPENAI_MODEL`, `OPENAI_KEY_PARAM`, `META_APP_ID`, `META_APP_SECRET_PARAM`, `META_GRAPH_VERSION`, `DASHBOARD_ORIGINS`.

Frontend env vars: `NEXT_PUBLIC_API_BASE_URL`, `NEXT_PUBLIC_AUTH_LOGIN_URL`, `NEXT_PUBLIC_META_APP_ID`, `NEXT_PUBLIC_META_ES_CONFIG_ID`, `NEXT_PUBLIC_FEATURE_WHATSAPP_CONNECT`.

Provide `.env.example` files and document every variable in `README.md`.

## 11. Build order (stop for review after each)

1. **Scaffold.** Workspaces, shared zod package, SAM template with table, bucket, HTTP API, JWT authorizer, one `GET /health` Lambda. README with deploy steps. An AWS Budget alarm at USD 10 in the template.
2. **Auth and profile.** Auth helpers, `GET /onboarding`, profile and settings endpoints with tests, dashboard login flow, wizard steps 1, 2 and 4.
3. **Products.** Manual CRUD, uploads, import worker with `llm.ts`, review table, wizard step 3, Products page.
4. **Yoco.** Key verification and storage, wizard step 5, Payments page.
5. **WhatsApp.** Embedded Signup behind the feature flag, connect handler, profile and display name editing, wizard step 6.
6. **Finish.** Done step, app shell, error states, loading states, mobile check, README complete.

## 12. Acceptance criteria

- A seller can sign in, complete every step on a 360 px wide phone screen and reach `READY` (WhatsApp step skippable while the flag is off).
- Uploading 3 photos of products returns an editable draft list within 60 seconds; confirming saves them as products.
- A request with seller A's token can never read or change seller B's items (tested).
- Yoco keys and Meta tokens never appear in DynamoDB, logs or API responses (tested).
- Invalid input returns 400 with field errors; the dashboard shows them next to the fields.
- `sam deploy` and the Amplify build work from a clean checkout following the README.
- Unit tests pass for every handler; `llm.ts` and external APIs are mocked in tests.

## 13. Out of scope for phase 1

WhatsApp message handling and the AI sales assistant, orders, Yoco payment links and webhooks, chat inbox and handover, seller billing, marketing messages, analytics, staff accounts management.