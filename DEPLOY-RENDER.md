# Existing development deployment: Vercel frontend and Render API

The develop branch uses the existing Vercel React/Vite frontend, Render Express API and MongoDB Atlas development database. No new service or database is required. General production deployment remains blocked.

See [the complete staging environment and security checklist](docs/PUBLIC-STAGING.md).

## Render API

Keep the existing service and develop branch. The repository-root Dockerfile now builds only the API with ffmpeg and CA certificates; it does not need frontend source or frontend/dist. A native Node deployment can run npm ci and npm start from backend with Node 24 or later. Use Render PORT; hosted startup defaults to 0.0.0.0, with HOST still supported.

Keep NODE_ENV=production and DEPLOYMENT_MODE=public-staging. Keep the existing MONGODB_URI, MONGODB_DB, persistent MFA_ENCRYPTION_KEY, MEDIA_STORAGE=mongodb, MAIL_MODE=resend, RESEND_API_KEY and verified MAIL_FROM. APP_ORIGIN must be https://dev.manzarulhaque.com. Do not change database names, create databases or change encryption keys. Credentials must remain scoped to that development database only.

FRONTEND_DIRECTORY is optional and should be unset/empty for this API-only service. Do not add a dummy frontend folder to bypass validation. STAGING_MONGODB_DB and tester credentials are not required. Stripe keys must be test-only; configured checkout also requires its existing test webhook secret. No secret belongs in Git or VITE_* variables.

Health checks: GET /api/v1/health or /healthz on the Render hostname. Both are public and return minimal readiness information. Failure to connect to Atlas or establish scoped permissions still blocks startup before application writes.

## Vercel React frontend

Use the existing project and develop branch, root frontend, build npm run build, output dist. Set the existing public VITE_DEPLOYMENT_MODE=public-staging build flag. Vercel serves pages/assets itself, forwards /api/* to Render and uses index.html for SPA routes. No VITE_API_URL or new credentials are required. The existing browser client uses same-origin /api/v1 requests, so Secure HttpOnly SameSite=Lax cookies work through the proxy without broadening CORS or trusting forwarded hosts.

The frontend configuration includes noindex, no-store and security headers; robots.txt is proxied to the staging API's disallow-all response. Keep normal user/admin authentication and MFA enabled.

## Verify after deploying develop

1. Confirm Render deployed the expected commit and health is HTTP 200.
2. Confirm https://dev.manzarulhaque.com loads Vercel assets and nested routes refresh normally.
3. Confirm signup, email OTP, login, recovery and staff MFA work with no tester gate.
4. Confirm unauthenticated orders/admin APIs return 401 and missing/foreign write origins are rejected.
5. Test small GridFS uploads and test-mode payments without touching existing records unnecessarily.

Do not delete or recreate the Atlas database to resolve startup errors. Keep all existing records and credentials private. A code push alone does not prove a successful Render build; inspect startup logs if public health remains unavailable.

Routing reference: https://vercel.com/docs/routing/rewrites
