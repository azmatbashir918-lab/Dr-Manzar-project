# Stripe integration review — Dr. Manzar website

## Test-mode implementation update — 9 November 2026

The SDK has been upgraded to major 23 and API `2026-10-28.endive` is explicitly pinned. Configuration accepts restricted and claimable test keys while blocking live keys. Test event mode, Checkout mode and PaymentIntent presence are checked. Checkout retries now use a buyer-scoped attempt ID and persisted Stripe request/edition snapshots, including recovery after a lost API response. The frontend checks test configuration readiness. Local CLI configuration/check/listener scripts were added; see `STRIPE-TEST-MODE.md`. The newly provided `.env` test key authenticated successfully and its signing secret was configured privately. A real test Checkout creation/retry and signed expiry webhook passed against isolated MongoDB. The running app reports test checkout configured. Successful test-card entry still needs a browser check. The historical findings below describe the earlier review; idempotency, key compatibility, version alignment and event-mode findings have now been addressed in local code. Invoice, dispute and broader reconciliation work remain separate.

Reviewed 6 November 2026. This is a source-code review and proposed work sequence, **not output from `stripe_implementation_planner`**. Stripe OAuth succeeded, but the requested planner is not exposed in the current running chat. No Stripe resources, invoices, charges or connected accounts were created during this review.

## Business context and current implementation

The application is a bilingual English/Urdu literary website using React, Node/Express and MongoDB. Signed-in, email-verified readers purchase one published digital book at a time through hosted Checkout. An order snapshots the private PDF editions and titles. Confirmed payments grant library entitlements and short-lived, session-bound downloads. Admin users require authenticator MFA. The user confirmed that **only Dr. Manzar sells books and there are no third-party payouts**. Payments and Invoicing are therefore the immediate scope; no Connect payout flow is needed for this confirmed model. The business registration country and invoicing workflow remain to be confirmed.

Current payment code: `backend/src/payments.js`, `backend/src/library.js`, `backend/src/app.js`, and `backend/test/mongodb/api.test.js`. The app accepts only test secret keys at present. Neither `STRIPE_SECRET_KEY` nor `STRIPE_WEBHOOK_SECRET` was configured when checked; actual sandbox Checkout has therefore not been verified with this account.

## Existing strengths

- Uses Stripe-hosted Checkout Sessions rather than collecting card data in this app.
- Derives amount/currency and purchased editions from the published server-side book record, not client-supplied prices.
- Requires account authentication, email verification and CSRF for checkout creation.
- Verifies the raw-body webhook signature and compares session ID, order metadata, amount and currency before fulfillment.
- Grants access through payment webhooks, including delayed payment success; a success-page redirect alone grants nothing.
- Uses a MongoDB event ledger, unique entitlement pairs and transactions for duplicate/concurrent event handling.
- Handles full/partial refunds and prevents late payment events from restoring a fully refunded entitlement.
- Retains original purchased editions independently of later edits to a book.

## Improvements to complete before live payments

| Priority | Finding | Recommended change |
| --- | --- | --- |
| High | A repeated checkout API request generates a fresh order UUID and idempotency key. Stripe creation is idempotent for one order, but retries of the application request can create multiple sessions. | Accept and persist a buyer-scoped purchase-attempt key, return the same pending order/session on retries, and test concurrent requests. |
| High | A session-create call can succeed at Stripe while the following MongoDB update fails. The order remains pending without its session ID. | Add recovery/reconciliation using a stable order idempotency key and session metadata. Keep delayed webhooks retryable until mapping is reconciled. |
| High | The webhook handler does not explicitly check event mode, Checkout `mode`, expected account context or require a PaymentIntent reference before granting a paid order. | Add strict sandbox/live separation and shape/account validation. Use account context in the event ledger and order lookup if Connect is enabled. Test cross-mode/account events and malformed paid events. |
| High | Checkout fulfillment is based on signed event data and internal snapshots; there is no Stripe API reconciliation path. | Build an idempotent fulfillment/reconciliation service that retrieves the Checkout Session and line items outside MongoDB transactions, validates the purchase and then commits entitlement changes. |
| High | Disputes, chargebacks, payment reconciliation and support refund actions are not implemented. | Define access/refund/dispute rules, add appropriate webhook handlers and an audited owner-only workflow. External refunds require Stripe-side results to be recorded, not just local state changes. |
| Medium | Configuration currently accepts `sk_test_` only and rejects restricted sandbox keys. | Support a least-privilege `rk_test_` application key, test its required Checkout/customer/invoice permissions, and keep both live secret and live restricted keys blocked in the development profile. |
| Medium | Customer identity is supplied as email on each Checkout; no persistent Stripe customer/account mapping exists. | Add a unique user-to-Stripe customer mapping suitable for the selected account/API capabilities, then reuse it for Checkout and invoices. |
| Medium | Backend SDK is on major version 19; API/webhook version alignment has not been reviewed against the current account. | Plan and test an SDK/API upgrade together, including existing event shapes and refund behavior. Pin the webhook endpoint to the intended version. Do not change account-wide versions blindly. |
| Medium | Customer receipts/invoices, tax/address collection and hosted invoice links are absent. | Select the invoicing workflow and business tax requirements first, then add authorized invoice access and reconciliation. Do not assume tax collection is required or configured. |

## Payments phase

1. Use a separate Stripe development sandbox. Add restricted test-key support in configuration, then configure a least-privilege sandbox key in `backend/.env` or the host's secret settings. Use a separate sandbox/key for CI. Never put keys in React, source control or chat. Hosted Checkout does not require a frontend publishable key for the current redirect flow.
2. Configure a test webhook destination for `/api/v1/payments/webhook`. For local development use Stripe CLI forwarding and the resulting `whsec_...` signing secret. MCP OAuth does not configure either application secret automatically.
3. Implement the idempotency, reconciliation and webhook validation improvements above.
4. Verify sandbox success, cancellation, decline, delayed success/failure, duplicate/out-of-order events, partial/full refunds, ownership and single-use downloads. Keep all payment operations in test mode until launch controls are complete.

## Connect — deferred for the confirmed single-seller model

Dr. Manzar is the only seller and there are no third-party payouts. Do not create connected accounts, commissions or transfer routes for the current integration. Revisit Connect only if another seller or payout recipient is introduced. At that point confirm business countries, fees, merchant identity and liability before implementation.

For an actual multi-party platform, evaluate Accounts v2 with hosted onboarding, capability/status checks, an internal seller/account mapping, account-scoped webhooks and owner-only administration. Select the charge model from the real funds flow. A single-recipient purchase and a multi-recipient revenue split require different routing/reversal designs. Include onboarding abandonment, incomplete requirements, disabled capabilities, payout failures and transfer reversals in the test matrix. Do not silently choose a commission rate, destination, merchant identity or liability allocation.

## Invoicing phase — choose one or both flows

- **Paid invoice after book Checkout:** enable the appropriate Checkout invoice-creation feature, persist the associated invoice and expose its hosted/PDF links only to the buyer. This is distinct from billing an unpaid customer and has separate Stripe pricing.
- **Admin-issued invoice:** an MFA-protected owner creates a draft for a customer, adds server-owned invoice items, reviews/finalizes it and explicitly chooses when to send it. Reconcile invoice lifecycle/payment events, persist Stripe IDs and provide an authorized invoice list. Sending invoices is an explicit user action; drafts must not automatically email customers during development.

Confirm invoice numbering/business details, currency, due dates, tax treatment, language and whether invoices unlock book entitlements. An invoice must not accidentally charge a buyer a second time after Checkout.

## Setup status

- Requested `stripe@anthropic-plugin-directory` install failed because that marketplace is not configured. Refreshing it also failed.
- Installed `stripe@claude-plugins-official` successfully in Claude user scope.
- Installed Stripe's documented Codex plugin, `stripe@openai-curated`.
- Added `https://mcp.stripe.com` to user-wide Codex configuration; OAuth completed successfully and the server is enabled.
- `stripe_implementation_planner` remains unavailable after server verification in the current chat. Start a new session to load it, then run it with the confirmed business context above. A planner-generated plan must be clearly distinguished from this provisional review.
- The user-requested `npx skills add https://docs.stripe.com` fallback completed successfully with global Codex scope; 10 official skills were installed under `~/.agents/skills`. Best-practices guidance was used for this review. This does not constitute a planner-tool run.
- Seven existing payment/refund/purchase-access regression tests passed against an isolated MongoDB replica set. They use signed test fixtures and a mocked Stripe Checkout client; they are not account-backed Stripe payment tests.

## Sources

- [Official plugin installation, including Codex](https://docs.stripe.com/agents/plugin.md)
- [Official MCP setup and implementation planner](https://docs.stripe.com/mcp.md)
- [Checkout fulfillment](https://docs.stripe.com/checkout/fulfillment.md?ui=full-page)
- [Connect charge models and responsibilities](https://docs.stripe.com/connect/charges)
- [Receipts and paid invoices](https://docs.stripe.com/receipts)
- [Invoicing API integration](https://docs.stripe.com/invoicing/integration)
- [API versioning and webhook alignment](https://docs.stripe.com/api/versioning)

The plugin-bundled best-practices skill names an older API version. The freshly installed official fallback guidance and current Stripe versioning documentation agree on API version `2026-10-28.endive`; the fallback guidance lists Node SDK 23. Plan the upgrade together with account and webhook version alignment rather than treating the bundled version string as current.
