# Account security and light form controls

## Using the new option

Open **Account → Security**, or choose **Account security** from the account menu. Admins also have a shortcut in the workspace sidebar. Both reader and staff accounts manage their own authenticator setting here.

- **Turn off:** confirm your current password and a fresh authenticator code or unused recovery code. If you just used the app code to sign in, wait for the next code or use a recovery code. Confirming turns off the extra sign-in factor, signs out other sessions and refreshes the current session/CSRF token.
- **Turn on again:** confirm your password, scan the QR code in your authenticator (or enter the displayed key), and verify the six-digit app code. Save the ten recovery codes shown once. Existing sessions are revoked when enrollment succeeds.
- **Cancel enrollment:** pending setup challenges and the pending key are removed; the failed-attempt budget is retained.

Readers start with authenticator verification off unless they choose to enable it. Staff retain the previous secure default until they explicitly disable an enrolled factor through these controls. No existing account was silently opted out. Signup email verification and password-reset email codes are separate and remain required by their existing flows.

The setting is per account. It does not allow readers to access admin routes, and it does not let an admin silently change another user's factor.

## API and enforcement

| Method | Route | Behavior |
| --- | --- | --- |
| GET | `/api/v1/auth/mfa/status` | Own enabled/required state; signed-in verified account; no secrets |
| POST | `/api/v1/auth/mfa/enroll` | Current password; returns a short-lived setup challenge |
| POST | `/api/v1/auth/mfa/enroll/cancel` | Cancels unconfirmed setup without clearing lockout counters |
| POST | `/api/v1/auth/mfa/disable` | Current password and unused authenticator/recovery proof; atomic factor removal and session rotation |

Settings writes require authentication, verified email, CSRF and the existing origin/rate checks. Setup/verification continue to use the existing challenge endpoints. Factor secrets remain encrypted and user-bound; recovery codes and challenges remain hashed. Passwords and codes are never audit details.

Only a successful disable operation writes `users.mfa_opt_out = true`. Profile/signup schemas reject attempts to set that flag. Enabling sets it false again. Staff guards and private article preview use the same policy: an enabled factor requires an MFA-verified session; a staff account without a factor is accepted only after explicit opt-out. Role, ownership and CSRF checks remain independent.

Five failed security confirmations trigger the existing 15-minute account-level lock. Correct codes cannot bypass an active lock. Recovery codes cannot be replayed. Factor changes remove outstanding challenges and recovery codes. Concurrent changes serialize through MongoDB transactions; audit failure rolls back factor, preference and session changes.

Password and existing-factor confirmation follows the reauthentication approach described in [OWASP's guidance on changing MFA factors](https://cheatsheetseries.owasp.org/cheatsheets/Multifactor_Authentication_Cheat_Sheet.html#changing-mfa-factors). This is an implementation/test record, not a claim of a complete security certification.

## Form styling correction

Legacy rules in `literary.css` forced near-black control backgrounds, borders and autofill with `!important`. Removed those conflicting overrides so the final sunlit palette applies consistently. Editable fields now use light ivory with dark text; disabled and read-only controls use gentle parchment shades. The intentional dark masthead and decorative library imagery are separate from form controls.

The readability browser checks now also reject visible dark text fields/selects and cover the new Security tab in both languages, on desktop and phone widths.

## Verification

The isolated API suite passes 66 tests, including new enrollment, cancellation, reader/owner/editor opt-out, origin/CSRF/role checks, private narration preview after staff opt-out, lockout, rollback and concurrent changes. The frontend suite passes 36 tests. Targeted browser tests cover admin opt-out, reader opt-in/login/opt-out, Urdu cancellation and light controls; screenshots use disposable QA accounts.

The actual localhost API was restarted with the existing private configuration and persistent MFA key. Health returns 200 and the new status route rejects anonymous access with 401. No real account's MFA preference was changed by the implementation checks.

The final browser coverage verifies 32 scenarios across the targeted security/readability run, the broader regression run and the final focused rerun. One older homepage assertion assumed a fixed article count; it was corrected to compare with the live API total and then passed. Axe checked 53 pages with zero reported violations. All 136 field/readability combinations had zero dark-control findings or horizontal overflow, and the final production build passed.

Visual review: `output/security-settings/review.html`. Preserved reports: `output/security-settings/report/index.html` (security/readability), `output/security-settings/broad-report/index.html` (broad run), and `output/redesign/report/index.html` (successful final security/statistics rerun).
