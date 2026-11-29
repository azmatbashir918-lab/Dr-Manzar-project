# Public staging review — develop

Status: public-staging implementation with startup compatibility fix on develop. The fix preserves existing database configuration; no live environment edits, Atlas credential changes or production-data access were performed.

## Modes

| Mode | NODE_ENV | Tester gate | User/admin security |
|---|---|---|---|
| Local development | development | off | normal authentication/roles/CSRF |
| private-testing | production | signed tester cookie required | normal authentication/roles/MFA/CSRF still required |
| public-staging | production | disabled | normal authentication/roles/MFA/CSRF still required |
| Actual production / unspecified hosted mode | production | startup blocked | release restrictions retained |

Public staging serves public pages, published content, account registration and recovery without tester credentials. Every method under /api/v1/testing-access returns 404; no tester cookie is issued or consumed. Old tester cookies have no authority and expire naturally. No Basic Auth challenge or tester redirect occurs. Normal manzar_session cookies remain HttpOnly, Secure, SameSite=Lax and distinct from the former tester cookie.

The public-staging frontend build removes the tester redirect branch. Private builds still support it only when the private server explicitly sends X-Testing-Access: required. No testing credentials or backend secrets enter browser bundles or storage.

## Database safety and release gates

- Use the existing explicit MONGODB_DB and MONGODB_URI. No additional staging database variable, naming allowlist, database creation, rename or data migration is required. Database names must satisfy normal MongoDB syntax.
- Require an authenticated Atlas SRV URI with verified TLS. MONGODB_DB explicitly selects the application database; a URI default/authentication database does not override it. Disabling TLS verification is rejected.
- Before application indexes or writes, connectionStatus(showPrivileges:true) must prove the authenticated database user has privileges confined to the selected database, with no wildcard/cluster/other-database resources or role/user-management privileges. Broad Atlas Admin/readWriteAnyDatabase credentials intentionally fail startup.
- Use a dedicated Atlas database user with readWrite on that development database only. Retain the existing development cluster and database. Keep production credentials out of this service entirely.
- Database scope checks also run for owner-creation and the MongoDB diagnostic command. They never print credentials or raw connection strings.
- Database name and privilege checks cannot determine whether someone manually copied production customer data into staging. Use synthetic/sanitized development data. No data migration or credential changes were performed.
- Hosted staging requires HTTPS APP_ORIGIN, persistent MFA encryption key, Resend email, MongoDB media storage and strict API origin validation. A frontend directory is not required for an API-only backend. If optional static hosting is configured, only frontend/dist is allowed and media directories must remain outside it. Cache/private media directories may not overlap that static root.

MongoDB reference: https://www.mongodb.com/docs/manual/reference/command/connectionstatus/

## Complete Render environment checklist

Use the existing Render web service on develop with the repository-root Dockerfile. Do not set secret values in Git, Docker ARG, frontend variables or screenshots.

| Variable | Required value / purpose |
|---|---|
| NODE_ENV | production |
| DEPLOYMENT_MODE | public-staging |
| APP_ORIGIN | https://dev.manzarulhaque.com (exact, no trailing slash) |
| MONGODB_URI | Existing secret Atlas SRV URI with credentials scoped to the selected development database; preserve the current cluster |
| MONGODB_DB | Your existing development database name, unchanged; Blueprint uses sync: false and imposes no default |
| MFA_ENCRYPTION_KEY | Persistent existing 64-hex-character secret; preserve it when preserving existing MFA accounts |
| MEDIA_STORAGE | mongodb |
| MAIL_MODE | resend |
| RESEND_API_KEY | Secret, sending-capable Resend API key |
| MAIL_FROM | Approved sender address on a domain verified in Resend; public mode rejects the resend.dev sandbox sender |
| FRONTEND_DIRECTORY | Leave unset/empty for API-only Render; optional legacy static hosting only, never required |
| HOST | 0.0.0.0 (Dockerfile default) |
| PORT | Render-provided port; server uses process.env.PORT, Docker fallback is 8000; do not hardcode a competing platform port |
| FFMPEG_PATH | /usr/bin/ffmpeg (Dockerfile default) |

For test checkout, also configure the following pair. With neither set, checkout remains unavailable; if a key is supplied in public-staging, a signing secret is mandatory:

| Variable | Value / purpose |
|---|---|
| STRIPE_SECRET_KEY | Secret Stripe test/sandbox key or least-privilege test restricted key; live keys rejected |
| STRIPE_WEBHOOK_SECRET | Secret signing key for the sandbox/test endpoint /api/v1/payments/webhook; signed live-mode events remain rejected |

TEST_ACCESS_USER and TEST_ACCESS_PASSWORD are not required and are ignored by public-staging config. Remove them from this service after rollout if no private-mode rollback is needed; keep rollback values in a secure secret store. No application JWT secret is required: existing normal authentication uses opaque server-side sessions.

Optional runtime cache-path overrides: COVER_DIRECTORY, AUDIO_DIRECTORY, AUDIO_WORK_DIRECTORY, PRIVATE_BOOK_DIRECTORY. Defaults remain beneath backend/data. Keep all outside frontend/dist; durable media is GridFS, not the disposable cache. SMTP_HOST/SMTP_PORT/SMTP_USER/SMTP_PASSWORD are not needed for Resend mode.

The Dockerfile builds only the backend dependencies and API, with ffmpeg and CA certificates. It neither builds nor copies frontend files and declares no frontend build arguments. The native Node server also defaults to 0.0.0.0 in hosted mode and respects Render PORT. No new environment variables are needed.

## Complete Vercel environment checklist

| Variable | Value |
|---|---|
| VITE_DEPLOYMENT_MODE | public-staging for the deployment serving dev.manzarulhaque.com |

No MongoDB, Stripe secret, webhook, Resend, MFA or tester credentials belong on Vercel or in VITE_* variables. There is no separate VITE_API_URL: requests stay same-origin at /api/v1 and proxy to Render.

Optional PUBLIC build variables, supported on both frontend builds:
- VITE_PUBLIC_CONTACT_EMAIL
- VITE_PUBLIC_CONTACT_PHONE
- VITE_PUBLIC_CONTACT_LOCATION
- VITE_PUBLIC_FACEBOOK_URL
- VITE_PUBLIC_INSTAGRAM_URL
- VITE_PUBLIC_YOUTUBE_URL

All are optional and intentionally visible to visitors. Only approved public information belongs in them. Vercel builds and serves the React bundle and static assets. Set public frontend build fields there, not on the API service. Vercel manages its build NODE_ENV; no backend-only environment variables are needed there.

frontend/vercel.json proxies /api/* and robots.txt to Render; other application routes use the local index.html SPA fallback. Static assets remain on Vercel. Global noindex, no-store and security headers apply to the frontend. Keep both deployments aligned to develop. Do not switch main, production domains or production database users. A custom staging domain may be a Vercel project Production alias; that does not authorize the backend's actual production mode. Set the variable in the Vercel environment(s) used by the staging alias.

## Endpoint and exposure review

| Surface | Public-staging behavior |
|---|---|
| Public pages/static frontend, published catalogues/details | guest access, no tester gate |
| Drafts/revisions/admin management/uploads | normal verified staff session, roles, MFA policy and CSRF required |
| User profile, orders, library, download links | normal authentication, ownership and CSRF required |
| Paid article body/narration, private PDFs | previews only for guests; ownership/paid membership rules required for full content; private file IDs stripped from public content |
| Public covers and explicitly public narration | intentionally public media; never upload confidential material to these fields, including draft media URLs |
| Paid narration raw media URL | rejected; protected article access route required |
| Payment webhooks | signature verified; only test-mode events accepted; browser Origin not required for signed server-to-server callbacks |
| /api/v1/health and /healthz | public Render monitoring; minimal status; no secret/config exposure |
| /api/v1/testing-access and descendants | 404 for every method, no login UI, cookie or redirect |
| Search indexing | X-Robots-Tag: noindex, nofollow, noarchive and robots.txt Disallow: / |

Static hosting is confined to frontend/dist; dotfiles are denied, no upload/private-storage directory is mounted. Input/file validation, decoded media processing, paid content snapshots, refund revocation, role enforcement, rate limits and generic error responses remain. Public-staging state-changing application requests require the exact Origin; missing/null/untrusted origins are rejected. Signed Stripe callbacks retain their separate verification boundary.

## Security risks and required live verification

Public staging is intentionally accessible to anyone. Noindex is a search instruction, not access control. Use only approved public literary material and synthetic/sanitized account data. Do not advertise staging as production or request real card payments.

Anonymous signups and enquiries can consume email/database/CPU quotas. Existing rate limits and OTP cooldowns remain enabled in real configuration. Forwarded IP headers are not blindly trusted; proxy users can share an IP-based rate limit. Monitor abuse, quotas, logs, storage growth and error rates during public testing.

Before enabling the mode, confirm a scoped Atlas user, verified Resend sender, real email delivery to a second recipient, Stripe test webhook delivery, backup/restore and monitoring. Resend sandbox senders only deliver to the permitted testing recipient: https://resend.com/docs/api-reference/errors . Test keys must stay server-side and live webhooks are never a fulfillment source for this deployment.

The no-index header and robots rules cannot remove pages that may already be indexed; request removal separately if necessary. Real external-service availability, email delivery and live CDN behavior cannot be established by isolated tests.

## Existing staging rollout checklist

1. Review the diff and test results on develop. No changes to main.
2. Retain the existing development database and verify its least-privilege user; do not copy real production customer data. Keep the persistent MFA key for existing MFA records.
3. Apply the Render checklist, changing DEPLOYMENT_MODE and setting the explicit database/origin controls. The Blueprint imposes no database name. Keep the current MONGODB_URI and MONGODB_DB values; do not create or switch databases. The legacy STAGING_MONGODB_DB variable is unused and can be removed. A manually-created service will not inherit render.yaml values automatically unless linked to its Blueprint.
4. Rebuild the API-only Render deployment and Vercel frontend from develop. Vercel root is frontend, build npm run build, output dist. Keep FRONTEND_DIRECTORY unset/empty on Render. No backend secret belongs in frontend build arguments.
5. As a fresh guest, confirm pages/catalogues work, tester routes are 404, no testing cookies/challenges exist, noindex headers are present, and health is 200.
6. Verify signup/OTP/login/reset, reader-only orders, staff MFA/permissions, private downloads and Stripe test purchase/refund. Verify 503 health on controlled dependency failure in an isolated environment, never by stopping a shared/live database.
7. For a rollback to private-testing, restore its tester credentials and rebuild the frontend mode as private-testing; retain all normal application security.

No live infrastructure settings were changed by the code fix. Render must rebuild the develop revision with the existing environment settings; verify its startup logs and public health endpoint after deployment.

## Final local validation

- Backend/security suite: 80/80 passed, including public/private mode separation, real MongoDB scoped-user versus broad-user privilege checks, exact-origin/CSRF rules, registration/OTP/recovery, MFA/roles, paid-content/private-file ownership, signed test payments/refunds and health failure handling.
- Frontend unit suite: 39/39 passed, including Vite's actual public build-mode environment handling and suppression of tester redirects.
- Complete browser/accessibility suite: 46/46 passed. Public-staging tests exercised the built React app through a Host-rewriting proxy with a disposable MongoDB replica set and mocked email delivery; guest access, OTP registration, secure login, reader/admin boundary, logout and reset passed. Existing private-testing proxy regression also passed.
- Public-staging production frontend build passed; compiled bundle inspection found no /api/v1/testing-access redirect target. Syntax and git diff --check passed.
- Docker CLI is not available locally, so an actual Docker image build was not executed. Render's Dockerfile change is limited to non-secret public build arguments; verify its image build during the reviewed rollout.
- Windows MongoDB test cleanup used the harness's fallback forced shutdown; the test process exited successfully with zero failures.
- External live Atlas scoping, verified Resend domain/delivery, Stripe sandbox webhook configuration and CDN behavior still require operator verification. No live environment variables, credentials, DNS, accounts or data were changed.

Use https://dev.manzarulhaque.com for interactive staging tests. The Render URL is the API/monitoring origin; visiting backend-hosted pages directly does not add a second allowed Origin for state-changing user requests.

## Startup compatibility fix

The database naming allowlist and redundant STAGING_MONGODB_DB requirement were removed. The existing MONGODB_DB selects the database even when the URI contains a different default database. The read-only authenticated privilege check still runs before index creation or application writes, rejecting cross-database, wildcard and user/role-administration privileges. A name alone cannot identify production data: operators must retain the known development database and credentials scoped only to it. Actual production deployment remains blocked. No live database records, credentials or environment values were changed by this fix.

Validation for the startup fix: backend 80/80 passed; frontend unit 39/39 passed; targeted public-staging proxy browser test 1/1 passed (including signup, OTP, login and reset). git diff --check passed. Tests used disposable local MongoDB, not Atlas. The live Render health request timed out before deployment; live startup success remains to be verified. Windows MongoDB cleanup used the test harness forced-shutdown fallback.

## Split deployment startup correction

Mandatory FRONTEND_DIRECTORY was incompatible with the existing Vercel React / Render API architecture. Static-root validation now runs only when optional static hosting is explicitly configured. Docker no longer builds or copies React. Vercel no longer forwards page/asset requests to the API. The hosted native Node listener binds to all interfaces by default. All other startup controls were reviewed: Atlas verified TLS and database-scoped permissions, explicit HTTPS APP_ORIGIN, persistent MFA encryption, GridFS, Resend sender configuration and Stripe test-only signing requirements are compatible with this split deployment and remain enforced. No proxy header is trusted to authorize requests, and cookies stay same-origin through /api rewrites.

The startup regression starts the actual server function from an empty temporary working directory, with NODE_ENV=production, no FRONTEND_DIRECTORY, no tester credentials, and scoped credentials on disposable local MongoDB. It checks health 200, protected endpoints 401, frontend/private paths 404, public catalogue access and rejection of missing/foreign origins even with a spoofed forwarded hostname. The browser regression now serves frontend files on a separate edge server and forwards only API paths to the API-only server.

Split deployment fix validation: backend 81/81 passed, frontend unit 40/40 passed, split-host browser regression 1/1 passed with the final Vercel security headers. The actual API listener started successfully with no frontend directory and scoped disposable MongoDB credentials. git diff --check passed. Docker is not installed locally, so the container image build must be verified on Render. Windows MongoDB cleanup used its forced-shutdown fallback; tests exited 0. No live database, credentials or environment settings were modified.

## Safe startup diagnostics

Startup now emits structured JSON for configuration, database-client initialization, MongoDB connection, scoped permissions, topology, indexes, mailer construction, application setup and HTTP listener. Each step emits started/completed; a failure emits startup_failed with step, errorType, errorCode and a sanitized message, plus a recognized cause type/code where available. Startup emits startup_ready only after the listener opens.

Messages are application-owned allowlisted descriptions. Raw exception messages, stacks, provider responses, database names, usernames, hostnames, connection strings, index duplicate values, config objects and environment values are never logged. Configuration errors preserve the existing fixed validation explanation and receive CONFIG_INVALID. Database scope and unsupported topology errors receive DB_SCOPE_VIOLATION and DB_TOPOLOGY_UNSUPPORTED. MongoDB codes 13/18/8000, index conflicts 85/86/11000, DNS/network failures and listener errors retain safe diagnostic classifications. No validation, role, MFA, CSRF, rate-limit, tester-mode or payment rules were relaxed.

On Render, a missing optional .env file is not by itself fatal: runtime settings come from Render's existing environment. Do not create or upload a secrets file just to remove the notice. Find the startup_failed record and last completed step. The previous generic catch in commit 23606d5 hid configuration exceptions and MongoDB/permission/index errors behind one line; the earlier private-testing deployment did not perform the public-staging database privilege check. A read-only check using the existing local Atlas settings reproduced DB_SCOPE_VIOLATION after a successful connection. This is not proof of the Render exception, whose injected settings cannot be inspected from this session. Do not bypass the scope guard or delete data to resolve it; use the deployed sanitized diagnostic to establish the live cause.

Diagnostic patch validation: full backend/security suite 84/84 passed; final targeted real-MongoDB startup integration 2/2 passed; diagnostic/actual Node-entrypoint checks 3/3 passed; split-host public authentication browser test 1/1 passed. All test data lived on disposable local MongoDB. The live Atlas diagnostic performed only connection/permission reads and reproduced DB_SCOPE_VIOLATION; no live indexes, records or permissions were changed. No new environment variables, dependencies, architecture or startup requirements were introduced.

## Per-privilege database-scope diagnostics

DB_SCOPE_VIOLATION now includes a sanitized databaseScope object: authenticatedUserCount, privilegeCount, failedConditions, rejectedPrivilegeCount and up to 50 rejectedPrivileges. Each entry identifies its original array index, resourceKind, collectionKind, whether its database matches the configured database, failedConditions, recognized action names and an unrecognized-action count. No actual database/collection names, user identities, role documents or raw connectionStatus response are logged. Only fixed enum labels, known action names, booleans and nonnegative counts pass the logging allowlist; entry counts remain visible when details are capped.

Conditions distinguish no_authenticated_users, privileges_not_returned, empty_privileges, database_mismatch, wildcard_database, missing_database, cluster_resource, any_resource, administrative_actions and malformed invalid_actions. The error wording describes actual resource restrictions instead of claiming that a named readWrite role was checked. The authentication database and role names are not compared with the application database. Same-database system.js and search-index privileges remain allowed. Wildcard, cross-database, cluster-wide and user/role-management privileges remain rejected. No Atlas exception has been introduced without evidence; missing/malformed privilege information fails closed.

A read-only check of the existing local Atlas configuration returned 38 privileges and confirmed database_mismatch, wildcard_database and cluster_resource, including wildcard find/insert/update/remove. This is a confirmed legitimate rejection of the local credential, not proof that Render uses the same identity or privileges. Render must emit the new sanitized databaseScope record to establish its exact failing resource before any policy exception is considered. No Atlas, Render or Vercel settings, credentials, environment variables, records, roles or indexes were changed during this inspection.

References: https://www.mongodb.com/docs/manual/reference/command/connectionstatus/ and https://www.mongodb.com/docs/manual/reference/built-in-roles/

Privilege-diagnostic patch validation: final full backend/security suite 88/88 passed; split-host public registration/OTP/login/recovery browser test 1/1 passed; git diff --check passed. Tests include real MongoDB scoped-user acceptance, broad-user rejection before writes, exact per-condition diagnostics and suppression of arbitrary names/secret-like labels. The legacy isolation test now asserts DB_SCOPE_VIOLATION rather than depending on the previous misleading readWrite error wording. No service settings, environment values or live data were modified.

## Runtime identity and target verification

The database_identity startup event compares the authenticated user returned by connectionStatus with the decoded URI username and the driver's parsed username, and compares the selected database and driver seed with the configured values. It reports boolean matches and 16-character SHA-256 tags for usernames, database names and targets; no full names, password, URI or environment object is emitted. Standard assigned-role names such as readWrite and atlasAdmin are allowlisted; custom role names are replaced with custom_or_unknown plus a tag. Role resource scopes distinguish the configured database, admin authentication database and other databases. A bounded optional hello read supplies replica-set/server tags, never addresses. Its failure is ignored for diagnostic purposes and cannot authorize a rejected privilege or add a mandatory startup dependency. Existing topology validation still runs normally.

DB_SCOPE_VIOLATION failures include the same safe databaseIdentity record. Identity evidence never substitutes for privilege validation: a matching username, selected database or cluster cannot make wildcard data access safe. Authentication through admin is not treated as a grant on the admin database; actual privilege resources still determine isolation.

A fresh read-only connection using the existing local settings confirmed all user/driver/target/database match checks true, with one assigned role: atlasAdmin. This role explains the local wildcard data permissions. The application constructs its client explicitly from the supplied URI; it does not select a different account or target based on role names. No confirmed false rejection was found. Render's new identity record must be compared before attributing this local identity to its deployment. Multiple clusters/projects may contain the same username; a role viewed in another scope does not establish this connection's effective privileges. No cloud settings, permissions, credentials, records, databases or deployment modes were changed.

Validation: 12 configuration/diagnostic tests passed, 8 targeted real-MongoDB startup/account/MFA/isolation regressions passed, and 1 split-host browser regression passed. Real startup tests verify decoded identity matches, selected database and seed matches, actual readWrite role evidence and server tags. Broad readWriteAnyDatabase still fails before indexes. Redaction tests cover arbitrary role/target/secret injection, and optional hello failure does not change the authorization result.

Atlas role configuration reference: https://www.mongodb.com/docs/atlas/security-add-mongodb-users/
