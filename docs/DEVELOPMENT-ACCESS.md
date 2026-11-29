# Unified private development access

## Latest verified fix: browser form Origin

Helmet's `no-referrer` header made the native tester form POST send `Origin: null`, so the exact APP_ORIGIN check rejected it. This was reproduced in Chrome with Helmet and a Host-rewriting frontend proxy. The live entry page was confirmed to have this header even with canonical navigation already deployed.

Only the tester entry response now sets `Referrer-Policy: strict-origin-when-cross-origin`. Origin validation itself is unchanged; missing/null/untrusted origins are rejected. Host/forwarded headers are not authorization inputs. No environment, proxy, credential, cookie, MFA or CSRF changes were needed. See the confirmed-root-cause section below for evidence and tests.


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

## TEST_ACCESS_ORIGIN investigation and correction

Live credential-free probes on 29 November 2026 found the same behavior on both domains:
- GET and HEAD tester entry: 200 without Origin.
- POST with Origin https://dev.manzarulhaque.com: 401 at credential validation (no credentials supplied); origin validation passed.
- POST without Origin: 403 TEST_ACCESS_ORIGIN.
- POST with the onrender.com Origin: 403 TEST_ACCESS_ORIGIN.
- The response's public CORS allow-origin is already the configured development frontend, not Render. No environment/proxy change was needed for the tested legitimate Origin.

The relative form action allowed users to open the form on the Render host and submit with Render's Origin, which is correctly rejected. The original browser request that triggered the report was not available; missing-Origin requests reproduce the same error, so the error alone cannot distinguish them.

Correction: render an absolute form action using the configured APP_ORIGIN. A nonce-protected inline navigation script compares browser location.origin with that configured origin and sends direct-backend visitors to the frontend entry page before sign-in. The script contains only the public URL, never credentials or cookie values. An explicit canonical sign-in link is provided for browsers without JavaScript. Forwarded headers and Referer are not used for any authorization decision. POST Origin validation is unchanged and never falls back when Origin is missing. The entry page has a restrictive CSP, including nonce-only scripts, canonical form-action, base-uri none and frame-ancestors none.

Regression tests cover GET/HEAD without Origin, canonical form action, CSP, forged forwarded host/proto, forged Referer, absent/null/wrong/lookalike Origin and correct Origin even with misleading forwarded headers. Chrome's local proxy smoke check now starts on the backend host, follows canonical navigation, signs in and confirms secure cookie behavior and account-page navigation. No credentials were sent to the live services during diagnostics.

Origin-fix validation: all 76 backend tests passed, Chrome canonical-navigation/reverse-proxy smoke test passed, node --check and git diff --check passed. No frontend files, environment values, proxy configuration, commits, pushes or deployments changed in this correction.

## Confirmed browser root cause (supersedes the earlier tentative diagnosis)

A real Chromium reproduction with the application's Helmet middleware shows the tester navigation-form POST sending the literal Origin value `null`. Helmet defaults Referrer-Policy to no-referrer. The Fetch Standard's append-Origin algorithm sets a non-CORS navigation request's serialized Origin to null under this policy. A manually constructed POST with the correct Origin bypassed this browser behavior, which explains why the earlier command-line probes passed origin validation and why the earlier smoke helper (without Helmet) missed the defect.

The exact rejection remains req.get('origin') !== config.origin. Host and forwarded host/proto do not participate. APP_ORIGIN is already correct in the observed live responses. No trust-proxy change is needed to authorize tester requests; untrusted forwarded headers remain unusable as an origin bypass. GET/HEAD navigation does not require an Origin. Form submission is POST and does.

Fix: set Referrer-Policy: strict-origin-when-cross-origin on the tester GET entry response only. Other application pages retain their existing Helmet policy. Missing, null, arbitrary and lookalike Origin values remain rejected for state-changing requests. Existing canonical entry navigation and secure-cookie behavior are preserved.

Tracked browser regression frontend/test/e2e/testing-access-proxy.spec.js includes Helmet and a real frontend reverse proxy that rewrites Host to an internal backend address while preserving Origin. It verifies actual browser-generated POST Origin, canonical redirects, secure cookie flags and host isolation, registration-page refresh, protected APIs, empty browser storage, rejected forged/missing/null origins and public health. Before the fix, the Helmet-based reproduction failed with Origin null and TEST_ACCESS_ORIGIN. After the fix it sends the frontend Origin and succeeds.

Primary references: https://fetch.spec.whatwg.org/#append-a-request-origin-header and https://github.com/helmetjs/helmet#referrer-policy . No live tester credentials were used.
Live confirmation: the deployed frontend entry page returned Referrer-Policy: no-referrer while already containing the canonical form action and browser-origin navigation script. This establishes that canonical navigation alone did not fix the reported browser-form issue. The previous diagnostic conclusion was incomplete; the Helmet policy/browser-generated null Origin interaction is reproduced and corrected by this patch.

## Final validation for the Referrer-Policy correction

- All backend tests: 76 passed, 0 failed.
- All frontend unit tests: 37 passed, 0 failed. Frontend production build passed.
- Full browser suite: 45 executed; 43 passed initially. Two legacy visual assertions expected the former homepage root image and opaque hero surface. They were updated to the approved desktop/mobile background and transparent hero; targeted reruns passed (the English public file's two cases passed, and the ornate/isolation case passed after its desktop/mobile expectation was corrected). No website styling was changed.
- The tracked Helmet + host-rewriting proxy security regression passed both standalone and inside the full browser run. It verifies browser-generated Origin, cookies, redirects, storage, protected API rejection and public health.
- Syntax check and git diff --check passed. The full browser HTML report retains the initial two assertion failures; the targeted rerun results described here correspond to the corrected tests.
- No commit, push, deployment, environment, credential or proxy/trust configuration change was performed. Only the tester entry response policy, tests and documentation changed.
