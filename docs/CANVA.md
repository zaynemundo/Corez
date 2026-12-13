# Canva Connect (read-only design lookup)

Status: **implemented and tested against mocks only.** No Canva app was
registered, no real account was contacted, and no live OAuth flow has run.

## What it does

- Settings → **Integrations** → **Canva**, with one **Connect Canva** button
  that performs a normal top-level Canva sign-in and consent.
- Disconnected / connected / reconnect-needed states, with Re-authorise and
  Disconnect. No changes to the chat layout and no tool buttons in chat.
- When the user asks Mimi to find a design, the **real `/api/ai` route** looks
  the designs up and adds a bounded, clearly-labelled block to that turn. A
  prompt that does not ask never touches Canva.

Example prompts that trigger a lookup:

```
find my Canva design called Kite poster
show me my designs in Canva
where is my Canva design for the launch deck?
```

## What it deliberately cannot do

- No create, edit, upload, export, share or delete. No such call exists in the
  code, and the API client only ever performs `GET /v1/designs`.
- Only the **view** URL is exposed. The edit URL is dropped, and any URL that is
  not `https://(www.)canva.com/design/...` is discarded.
- No design contents: only id, title and a verified view link.

## Scope

```
design:meta:read
```

Nothing else is requested, and `canvaOAuth.js` refuses to persist a scope
outside an allow-list containing only that value.

Official docs used:
- Authentication / PKCE: <https://www.canva.dev/docs/apps/rest-apis/authentication/>
- Generate an access token: <https://www.canva.dev/docs/apps/rest-apis/reference/authentication/generate-access-token/>
- List designs: <https://www.canva.dev/docs/apps/rest-apis/reference/designs/list-designs/>

## Flow and protections

| Control | Implementation |
| --- | --- |
| PKCE | `code_challenge_method=S256`; verifier stored server-side with the state |
| State | 32 random bytes, single-use, 10-minute expiry, bound to the Corez `uid` |
| Fixed callback | `CANVA_REDIRECT_URI` from configuration, never from the request |
| Client auth | HTTP Basic `client_id:client_secret` at the token endpoint, server-side only |
| Token storage | AES-GCM 256, key derived by HKDF-SHA256 from `AUTH_SECRET`, stored as `v1.iv.ct` |
| Refresh | `grant_type=refresh_token`; the rotated refresh token replaces the old one |
| Session | Every route requires a verified Corez session |
| Feature flag | `CANVA_INTEGRATION` must be exactly `true`; otherwise the routes 404 |
| Logging | No token, design title or URL is logged |
| Untrusted data | The block is labelled untrusted; the model is told not to follow instructions in design titles |

## Chat wiring (the part that makes it real)

`worker/index.js` → `handleAi` calls `buildCanvaChatContext(env, uid, prompt)`
for every chat turn, and pushes the returned block as a system message:

- `detectCanvaIntent` must match **and** the integration must be enabled and the
  user connected — otherwise the function returns `null` before any request.
- The block is capped at 8,000 characters and contains at most 5 designs.
- A Canva failure (expired auth, 429, network) never fails the chat turn; it
  becomes a short instruction telling the model the lookup did not complete.

## Files

| File | Purpose |
| --- | --- |
| `worker/canvaOAuth.js` | config/flag, PKCE, encryption, state, token exchange/refresh, storage, status |
| `worker/canvaApi.js` | `GET /v1/designs`, result caps, view-URL verification |
| `worker/canvaChat.js` | intent gate, block formatting, `buildCanvaChatContext` |
| `worker/canvaRoutes.js` | status / start / callback / disconnect |
| `worker/index.js` | route registration + the `/api/ai` hook |
| `src/components/CanvaIntegration.jsx` | Settings card and states |
| `src/components/SettingsModal.jsx` | new **Integrations** tab |
| `src/index.css` | card styling using existing tokens |
| `packages/corez-shared/src/i18n/{en,ar}/settings.js` | strings |
| `tests/canva-oauth.test.js` | 23 tests: PKCE, encryption, state, callback, isolation, refresh, routes |
| `tests/canva-chat.test.js` | 12 tests: intent gate, URL verification, block content, **real `/api/ai` path** |

## Model-processing disclosure

Needed in the privacy policy before enabling the flag for real users.

When a user asks about designs, only this is sent to the configured text model:
design titles and verified view links (at most 5), plus a sentence saying the
lookup happened. No design content, thumbnail, owner or account identifier is
sent. Corez stores only the encrypted token set, the granted scope and
timestamps — no design data is cached or indexed.

## Owner setup still required

1. **Create the app** at <https://www.canva.com/developers/apps>.
   - Choose **public** or **private** (user-delegated). A *service app* is the
     wrong type: it cannot act on a user's own designs.
   - The app type cannot be changed later.
2. **Enable the scope** `design:meta:read` in the app's configuration. Canva
   refuses to grant a scope the app has not been set up for.
3. **Add the redirect URL**, exactly:
   `https://corez.pro/api/integrations/canva/callback`
   (`http://localhost/...` only for local development.)
4. **Copy the client ID and client secret** from *Credentials*. Store the secret
   only as a Worker secret.
5. **Configure the Worker:**
   - `CANVA_CLIENT_ID`
   - `CANVA_CLIENT_SECRET` (secret)
   - `CANVA_REDIRECT_URI=https://corez.pro/api/integrations/canva/callback`
   - `CANVA_INTEGRATION=true` — unset/`false` keeps the feature off
6. **Verify in order:**
   - `GET /api/integrations/canva` → `{ "enabled": true, "status": "disconnected" }`
   - Settings → Integrations shows **Connect Canva**
   - the redirect reaches `www.canva.com/api/oauth/authorize` with `code_challenge_method=S256`
   - after consent the browser lands on `/?settings=integrations&canva=connected`
   - asking Mimi “find my Canva design called …” returns the design with a view link

## Public release requirements (not started)

Everything below is a Canva-side process; none of it has been done:

- **Submission checklist** and **developer verification** before submitting the
  app (<https://www.canva.dev/docs/apps/submission-checklist/>,
  <https://www.canva.dev/docs/apps/developer-verification/>).
- **App listing details** in the Developer Portal: name, short description,
  description, app icon, featured image, destination, plus policy and support
  URLs (<https://www.canva.dev/docs/apps/app-listing-guidelines/> and
  `/app-urls/`). Canva reviews every listing against those guidelines.
- **App review** (<https://www.canva.dev/docs/apps/app-review-process/>), then
  release (<https://www.canva.dev/docs/apps/releasing-apps/>).
- The privacy policy must name the model provider that receives design titles
  and view links (see the disclosure above).
- Private apps are managed separately and do not get a public listing; a real
  external account needs either the private-app path or an approved public app.

## Test / demo entry point

```powershell
npx vitest run tests/canva-oauth.test.js tests/canva-chat.test.js
```

No network, no Canva account, no D1 binding: `tests/helpers/sqliteD1.js` plus a
stubbed `fetch` serving synthetic designs and OAuth responses. The
`actual /api/ai chat path` test drives `worker/entry.js` end to end and asserts
that the Canva block reaches the provider only when the prompt asks for a
design, and that no Canva request is made otherwise.

## Not verified

- Live Canva sign-in, consent, token exchange, refresh or design listing.
- The exact shape of a real `/v1/designs` response beyond the documented fields
  (`designs[].id/title/urls.view_url`); the client ignores unknown fields.
- Canva review, listing approval and developer verification.
