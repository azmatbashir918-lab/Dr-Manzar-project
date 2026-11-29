# Unified private development access

## Request flow

Vercel forwards all requests (including HTML and built assets) to the existing Render Docker application. The explicit `routes` catch-all precedes filesystem serving, so the Vercel static build cannot bypass the tester gate. Render serves the existing built frontend after authorization. Do not replace this with an API-only proxy: that leaves website content public.

Unauthenticated page requests redirect to `/api/v1/testing-access`. Its server-rendered form POSTs tester credentials over HTTPS, verifies the exact configured origin and rate limits attempts. Successful access sets a separate four-hour HMAC-signed cookie and redirects to `/`. No frontend credential bundle, localStorage or sessionStorage is used. No Basic authentication challenge is emitted.

Cookie: `__Host-manzar_testing`, HttpOnly, Secure, SameSite=Lax, Path=/, no Domain attribute. Through Vercel it belongs to dev.manzarulhaque.com. The onrender.com host has a separate cookie; access it directly for monitoring only. No third-party-cookie or SameSite=None workaround is needed. A local non-production app uses the unprefixed cookie without Secure.

API denial: HTTP 401 with `TEST_ACCESS_REQUIRED`; the frontend redirects to the tester entry page before processing normal account-session errors. Expiry does not remove the reader/admin cookie. Sign in as reader/admin remains a separate action, including existing MFA and CSRF checks.

## Required existing configuration

- Preserve NODE_ENV=production and DEPLOYMENT_MODE=private-testing.
- APP_ORIGIN must be https://dev.manzarulhaque.com (exact origin, no trailing slash).
- Preserve existing TEST_ACCESS_USER, TEST_ACCESS_PASSWORD and persistent MFA_ENCRYPTION_KEY; nothing is exposed through VITE_* variables.
- Render must use the existing root Dockerfile and FRONTEND_DIRECTORY=/app/frontend/dist, which includes the frontend build. A backend-only service without frontend files cannot serve this all-request proxy configuration.
- Deploy coordinated backend + Vercel routing changes after review. Do not deploy the proxy first against the old Basic-auth backend.
- All tester responses are private/no-store. Confirm Vercel does not have a separate cache override or an older deployment alias serving static files.

## Monitoring and exceptions

Exact GET /api/v1/health remains public (200 or 503 with minimal status). Existing /healthz stays available. Signed Stripe webhooks retain their existing explicit bypass and signature verification. Other protected requests require tester access; Basic credentials no longer work.

## Expiry, sign-out and revocation

POST /api/v1/testing-access/logout with the exact allowed Origin clears only the tester cookie; it does not sign out a reader/admin. Sessions expire after four hours. Stateless sign-out clears the browser cookie but does not revoke a copied token before expiry. Rotating the tester password invalidates every tester token; changing MFA_ENCRYPTION_KEY also does so, but must not be used casually because it protects existing MFA data.

## Verification limits

Automated tests cover origin checks, invalid credentials, cookie attributes, tampering, expiration, independent application permissions, CSRF, health availability and no WWW-Authenticate challenge. Live Vercel/Render deployment and environment configuration require a post-deployment smoke check; no deployment is authorized or performed in this change.

## Routing references

Vercel's routing specification supports an external URL destination with capture groups: https://vercel.com/docs/build-output-api/configuration . External proxy routing preserves the browser-facing URL: https://vercel.com/docs/routing/rewrites . Deployment environment values are configured in Render rather than frontend bundles: https://render.com/docs/configure-environment-variables . These documents establish the intended topology; the live service has not been changed or smoke-tested with this patch.

## Local review results

- Backend: 75/75 tests passed against a disposable MongoDB replica set, including private gate, expiration/tampering, MFA, CSRF, health 200/503, signed webhooks, payments and access controls.
- Frontend: 37/37 tests passed; production build passed.
- Chrome local reverse-proxy smoke test passed: one tester sign-in, Secure/HttpOnly/SameSite=Lax cookie, inaccessible document.cookie proof, empty local/session storage, registration navigation, refresh and API requests without a Basic challenge.
- git diff --check passed. No commits, pushes, deployments, database credentials or environment edits.
- The Windows MongoDB test harness needed its fallback forced shutdown during cleanup; test process exited successfully with zero failures.
