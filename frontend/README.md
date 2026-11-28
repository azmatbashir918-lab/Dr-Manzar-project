# Local React website

The current visual system is the **sunlit literary library**: cream parchment, antique gold, warm brown and burgundy, with readable English/Urdu typography. All existing routes and content-management/payment contracts are preserved. See [the redesign inventory and handoff](../docs/SUNLIT-REDESIGN.md); screenshots are collected in `output/sunlit/review.html`.

This frontend runs beside the existing Node.js backend. It is local-only; nothing is deployed. Vite proxies `/api` (including media/downloads/cookies) to `http://127.0.0.1:8000`. Open **http://localhost:5173**, matching the backend's default allowed browser origin.

For temporary hosted testing, the root Dockerfile builds React and serves it through Express on the same Render URL as the API, including nested English/Urdu routes. See [DEPLOY-RENDER.md](../DEPLOY-RENDER.md). The files are prepared locally; a live deployment still requires connected accounts and working secrets.

The backend requires MongoDB (Atlas or a local replica set). Configure its credentials before starting the API; authentication failures appear as an unavailable API. Frontend routes and request formats are unchanged.

## Start from the project folder

```powershell
# Terminal 1, if the API is not already running:
npm.cmd run dev:api

# Terminal 2:
npm.cmd run dev:web
```

Install frontend dependencies with `npm.cmd install --prefix frontend` when needed. Root scripts: `npm.cmd run build:web`, `npm.cmd run test:web`, `npm.cmd test` (backend). Only the development server proxies the API; `vite preview` previews static build output and is not the integrated testing environment.

## Pages to review

### Email codes for signup and password reset

Signup now opens `/en/verify-email` or `/ur/verify-email` with the entered email address and a six-digit code field. Forgot password opens `/reset-password`; verify the emailed code first, then set and confirm the new password. The browser keeps the five-minute reset authorization in component memory only. Reloading that step requires requesting a new code. Codes expire in 10 minutes; resend is available after 60 seconds, subject to server account/IP limits. Wrong-code attempts, code reuse and expired authorizations are rejected by MongoDB-backed checks.

With `MAIL_MODE=resend`, use a permitted `MAIL_FROM` and private `RESEND_API_KEY`. The default `onboarding@resend.dev` sender permits testing to the Resend account's own email; other recipients need a verified sending domain. Authenticator codes for staff MFA remain a separate second factor.

`npm.cmd test` includes interactive DOM tests for signup navigation, six-digit codes with leading zeros, reset confirmation, errors, resend cooldown, expiry and Urdu rendering, as well as the existing server-render checks. An opt-in live provider test is available from `backend`: set `OTP_TEST_EMAIL` to an authorized test recipient, then run `node --env-file-if-exists=.env scripts/test-live-otp.js --send`. This sends two real messages and exercises signup/reset against an isolated temporary Atlas database. It removes that test database afterward and never changes application accounts. Provider acceptance is checked; the recipient must separately confirm inbox delivery. Do not run it without permission from the recipient.

### Add articles

Once the API can connect to Atlas, run `npm.cmd run dev:api` and `npm.cmd run dev:web` from the project folder. Open `http://localhost:5173/en/admin?section=articles` (or `/ur/admin?section=articles`). Sign in with an owner/editor account and complete authenticator verification. If no owner exists, run `npm.cmd run setup:admin` in an interactive terminal against the same database; public signup creates readers only.

Select **New entry**, enter a unique lowercase hyphenated slug, then enter the English and/or Urdu title, summary and article text. Save the draft; it persists in MongoDB and appears in the article list after reloading. Drafts need no audio. Before publishing, upload narration for each included language (or provide an HTTPS recording URL), save, preview and publish. The published article appears at `/en/articles/<slug>` and `/ur/articles/<slug>` for the available translations. Saving later changes retains the current live version until republishing.

Text entered without that language's title shows an error instead of being silently removed from the saved draft. If saving fails, check the displayed error and `npm.cmd run check:mongodb` in `backend`; no browser-local/mock storage substitutes for MongoDB.

- `/en` and `/ur`: sunlit library hero, live published-content totals, ornamental featured-book carousel, approved author content, articles/blogs/video, existing reader/newsletter area and bookshelf footer. The root address remembers the selected language. Carousel controls and pagination use the real featured feed; production book counts and covers are never invented.
- `/en/books`, `/en/articles`, `/en/videos`: published catalogue, search and detail pages. Locale prefixes work for all screens.
- `/en/sign-up`, `/en/sign-in`, `/en/forgot-password`: registration, verification, session login, MFA and password recovery.
- `/en/account`: profile/preferences, real order status and purchased library.
- `/en/library` and `/ur/library`: purchased PDF editions and protected download actions.
- `/en/contact`: stored contact/speaking enquiries.
- `/en/admin`: protected content workspace, bilingual editing, narration/cover/private-PDF upload, preview readiness, publishing/unpublishing and revision restore; owner-only users/orders views.

Missing real portrait/book assets are labelled placeholders; no made-up author biography, book titles, reviews or sales are presented as facts. The homepage shows placeholder book designs only until published books exist. Catalogue pages show genuine empty states. Publish your own content from admin to replace the placeholders. For the biography page, create a `pages` item with slug `about`.

## First staff account

From the project folder run `npm.cmd run setup:admin` in an interactive terminal. Enter your name/email/password; password entry is hidden and confirmed. The command creates an owner directly in the local backend database. No shared/default credentials are created, and public signup creates readers only. The script also still accepts `ADMIN_NAME`, `ADMIN_EMAIL`, `ADMIN_PASSWORD` environment variables; clear the password variable afterwards.

Sign in at `/admin/login`. The reader sign-in remains separate; existing `/en/admin` and `/ur/admin` bookmarks redirect to `/admin/dashboard`. On first staff sign-in, scan the locally generated QR with an authenticator or enter the displayed setup key. Verify the code and save the ten recovery codes offline. Codes/keys are never sent to an external QR service or saved in localStorage. Staff permissions and MFA are checked by the backend, not merely hidden in the interface.

Both readers and admins can manage authenticator verification at **Account → Security** (`/en/account?tab=security` or `/ur/account?tab=security`). Turning it off requires the current password and a fresh app code or unused recovery code, and signs out other sessions. Readers can enable it here too. Email codes for signup/reset are separate. See [Account security](../docs/ACCOUNT-SECURITY.md).

## Verification and reset mail in local development

Use the mail delivery mode configured in `backend/.env`. Signup and password recovery use six-digit email codes entered on the verification/reset forms; legacy verification/reset URL tokens are not the current flow. Keep message files and codes private. Authentication uses HttpOnly cookies plus a CSRF token held in memory. On reload `/auth/me` restores the session. The frontend stores only its language choice in localStorage.

## Suggested visual test

The reader account at `/en/account` or `/ur/account` now includes Overview, Manzar Book Library, My Library, My Orders, and Profile & Settings. Customers can search published books, page through results, play supplied narration, read excerpts, and start Stripe test Checkout directly from book cards. Active purchased editions show an owned-book link to My Library. Orders and private downloads are paginated; the account and order screens provide refresh controls.

To choose featured books, open a book in admin, check **Feature this book in the reader account**, save the draft, and publish. Featured selections appear on the homepage and reader dashboard only after publishing. Removing the flag also requires publishing. No sample books are inserted automatically.

Account cards check ownership before offering checkout. The backend rejects a new purchase when the signed-in customer already has active entitlements for that book. Full refunds revoke access and allow a later purchase; partial refunds retain ownership. Payment confirmation and downloads still depend on signed webhooks. Use `npm.cmd test` in `frontend` for interactive account tests; these mock network responses and complement the MongoDB-backed backend tests.

1. Open English and Urdu homepages; resize the browser to phone width and test the menu.
2. Sign up as a reader, verify email, sign in, change preferences, sign out and exercise recovery.
3. Sign in as staff with MFA. Create a draft book with one/both language titles; save before uploading a private PDF. Upload its cover, narration for each included language and private edition(s); save again.
4. Preview, resolve readiness issues and publish. Open its public detail page, play narration and verify the language switch.
5. Edit with Save draft; confirm the live version stays unchanged. Publish or restore an earlier revision as a draft. Unpublish and confirm the public page disappears.
6. Send a contact enquiry and inspect it in admin. Owners can review readers/orders and suspend/reactivate reader accounts with a reason.

Stripe is **test-only**, uses real backend endpoints and requires local test credentials. Checkout is not fabricated as successful. Signed paid webhooks unlock the exact language editions attached when checkout began. My Library downloads use fresh five-minute, single-use links tied to the signed-in buyer session. Full refund events revoke access; partial refunds retain it. A pending return-page order refreshes status automatically, and paid orders link to the library.

To test purchases, publish a book with private PDF edition(s), price/currency and narration; configure Stripe test credentials and forward signed webhook events to the backend. Complete a test checkout as a verified reader, then open the library. No fake purchase/grant button or bypass is included. Newsletter signup, shipping, refund initiation, disputes and page audio without supplied recordings remain pending. Admin preview uses actual backend readiness errors. Existing orders from before edition snapshots were introduced need explicit reconciliation; they are not assigned today's files automatically.

Google Fonts enhance English/Urdu typography; system fonts are fallbacks when offline. Chrome/Playwright checks now cover public, reader and admin routes, English/Urdu, accessibility, responsive text and the live featured carousel using an isolated QA database. Run `npm.cmd run test:e2e` from `frontend`; the browser report is written to `output/redesign/report/index.html`. Production hosting, SEO pre-rendering, email translations and final policy/content approval remain later work.

## Separate administration portal

Open `/admin/login` for staff and `/login` for readers. Administrator sign-in uses the existing MongoDB accounts, server role verification and MFA; there is no public admin registration. `/admin/dashboard` has its own layout, profile/settings, View Website and Logout. Only authenticated staff see Back to Admin on the public site. Owners retain user/order management and editors retain their existing limits. See [routes, security and test scenarios](../docs/ADMIN-PORTAL.md).
