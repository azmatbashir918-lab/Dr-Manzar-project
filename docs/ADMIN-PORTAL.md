# Separate administration portal

The reader website and administration portal share the existing MongoDB users, sessions, passwords, email recovery and MFA implementation. No account migration or role change is needed.

## Routes

| Entry point | Behavior |
| --- | --- |
| `/login` | Opens the preferred English/Urdu reader login. Existing `/en/sign-in` and `/ur/sign-in` remain supported. |
| `/account` | Opens the preferred-language reader account, preserving query parameters. Guests go to reader login and return after authentication. |
| `/admin/login` | Dedicated administrator sign in. Optional `?lang=en` or `?lang=ur`. No public admin registration. |
| `/admin/dashboard` | Server-verified management workspace. Existing owner/editor permissions remain intact. |
| `/admin/profile` | Administrator identity and verified email; links to the existing profile editor. |
| `/admin/settings` | Existing account security controls, including optional MFA. |
| `/admin/forgot-password`, `/admin/reset-password` | Existing email OTP recovery inside the administration layout; returns to admin login. |
| `/en/admin`, `/ur/admin` | Compatibility redirects to the separate dashboard, preserving the language and section query. |

The admin sign in uses dark antique brown, gold accents and a feather masthead. The dashboard has its own masthead, Admin Mode indicator, sidebar and management toolbar. Public headers, footers and language switching retain their design.

## Reader and administrator journeys

Readers use login, signup, profile, purchases, reading, orders and logout without management links. A reader submitting valid credentials to admin login receives an authorization error and a reader-login link, without receiving an admin session or MFA setup challenge.

Administrators sign in at `/admin/login`, complete existing MFA if their account requires it, save any newly issued recovery codes, and arrive at `/admin/dashboard`. The sidebar includes existing book, article, blog, page, video and enquiry management. Users/orders remain owner-only. Profile/settings are available from the management navigation.

View Website opens the public site using the same authenticated account. Only staff see a subtle Back to Admin link there. Switching views changes neither identity nor permissions. Logout in either view revokes the shared session in MongoDB and clears the cookie and client state.

## Server enforcement

- `POST /api/v1/auth/admin/login` reuses the same credential verifier, shared login limiter, verified/suspension checks, session issuer and MFA service as reader login. It additionally checks owner/editor status before issuing a challenge or session, and repeats that check within the authentication transaction.
- Admin MFA challenges carry an administration flag. The server rechecks the current database role during setup and verification; a demoted user cannot complete an outstanding administration challenge.
- `GET /api/v1/admin/session` uses the same authentication, verified-email, role and MFA middleware as every other management endpoint. The frontend waits for this server check before mounting protected management components. Hiding a navigation link is never the authorization boundary.
- Public signup always creates a reader. Profile input rejects role and security-policy fields. No public administrator registration or self-promotion endpoint was added.
- Existing MFA opt-out preferences remain respected. No real account's MFA preference, password or role is changed by these changes.
- Management API success and error responses use no-store caching. Authenticated fetches bypass browser HTTP caches. When Node serves the frontend, administration and account HTML also uses private/no-store headers; SPA HTML contains no account data.
- Expired protected API requests clear client authentication and redirect admin users to admin login. Dashboard entry/refresh revalidates against the server; focus, visibility and periodic checks catch server-side revocation. Successful background checks preserve unsaved editor text.
- Browser history restoration revalidates the session. Same-origin logout signals clear other open tabs. Logout tolerates an already-expired session and retains a retryable error when the server is unavailable.

## Verification

The MongoDB suite passes 68 tests and the frontend suite passes 37 tests. The dedicated browser scenarios cover all ten requested cases:

| Requested scenario | Coverage |
| --- | --- |
| Guest opens admin login | Dedicated themed form, recovery, no signup, accessibility audit |
| Guest opens admin dashboard | Redirect to admin login; no management component mounted |
| Reader uses admin login | Server rejects; no session issued; reader login link |
| Administrator login | Password, MFA enrollment/verification, recovery acknowledgement, dashboard redirect |
| Administrator visits website | Shared session retained; public header present |
| Administrator returns | Back to Admin returns to the protected dashboard |
| Administrator logout | Session revoked; dashboard/API/history access denied |
| Reader logout | Reader session revoked; account/orders inaccessible |
| Protected route refresh | Administrator/reader sessions restored; guest redirects remain stable |
| Direct unauthorized APIs | Guest 401, reader 403, editor denied owner APIs; no-store error responses |

Additional checks cover unverified/suspended staff, role changes during MFA, expired sessions, CSRF/origin controls, Urdu phone layout, profile/settings, existing MFA on/off flows and unsaved draft preservation during background session verification. Browser fixtures use disposable local MongoDB data; they never modify the configured project database or send real email.

Local entry points: `http://localhost:5173/admin/login` and `http://localhost:5173/login`. No production deployment is performed.

Final validation: all 39 unique browser scenarios were verified across the broad regression run and the successful 20-scenario affected-flow rerun. The broad run initially caught legacy portal-title/permission expectations, one label selector, a dependent test fixture, and a reader logout redirect race. Those were corrected; every affected scenario passed on rerun. The final frontend production build passes. Axe reports zero violations on 53 audited pages; 136 English/Urdu readability/control combinations report no horizontal overflow or dark form controls.

The actual localhost API was restarted with the existing private configuration and persistent MFA key. Guest smoke checks verify both language login pages, MongoDB health (200), admin-login validation (400 for an empty body), and protected administration access (401 without a session). No real passwords, roles or account records were changed. Visual review: `output/admin-portal/review.html`; successful affected-flow report: `output/redesign/report/index.html`; preserved initial broad report: `output/admin-portal/full-regression-report/index.html`.
