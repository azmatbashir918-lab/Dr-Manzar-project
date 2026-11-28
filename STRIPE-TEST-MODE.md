# Local Stripe test payments

The app supports hosted Stripe Checkout in **test mode only**. It rejects live secret/restricted keys and live webhook events. The Node SDK targets API `2026-10-28.endive`. Confirmed signed test payments grant the snapshotted PDF editions in the buyer's library; cancelled, unpaid or failed sessions do not.

## Current account setup

The official Stripe CLI is installed. The test key currently configured privately in `backend/.env` authenticated successfully, and the webhook signing secret has been configured. The API and test webhook listener were started locally. A real test Checkout Session was created and expired; the signed expiry webhook updated its isolated order without granting a PDF. Successful card entry still needs manual browser verification. The first disposable diagnostic sandbox is not used by the application. No credentials are stored in source files or frontend bundles.

If you already have a working test key in `backend/.env`, no CLI browser login is required by these helper scripts. To use a CLI-authenticated development sandbox instead, sign in from the project folder:

```powershell
stripe.cmd login --config backend/data/stripe-cli/active-config.toml
```

After authorization, run these from `backend`:

```powershell
npm.cmd run stripe:configure
npm.cmd run stripe:check
npm.cmd run stripe:listen
```

`stripe:configure` uses the existing `.env` test key first, or the CLI profile's test key if none is configured, and retrieves the webhook signing secret without displaying either. It writes them to the ignored `backend/.env`; it refuses to replace a different existing application key. It accepts standard, restricted and claimable sandbox test keys. Prefer least-privilege restricted credentials when configuring a long-term development account. `stripe:check` performs a read-only Checkout API request. `stripe:smoke` creates and expires one real test Checkout in a temporary MongoDB database to verify signed webhook delivery, then removes the disposable database/files; no card is charged.

Keep `stripe:listen` running in a separate terminal. It forwards signed events to `http://127.0.0.1:8000/api/v1/payments/webhook`; output redacts key/signing-secret patterns. Restart the API after configuring its environment. A nonstandard global CLI location can be supplied via `STRIPE_CLI_SHIM`.

If the CLI profile has a claimable sandbox, its private claim URL and expiry are copied to `backend/data/stripe-cli/sandbox-info.json` during configuration. Claim before expiry to retain it. Do not share the profile or claim URL.

## Test a purchase

1. Start the API and React website. Sign in as staff with authenticator MFA. Publish a small sample book with at least one private PDF, a price/currency and narration for each published translation.
2. Sign in as an email-verified reader and open that book. The **Test checkout** button is enabled only when the API reports both Stripe credentials and a webhook signing secret configured. This is configuration readiness, not a guarantee the listener is running.
3. Open hosted Checkout. In the Stripe **test** checkout use test card `4242 4242 4242 4242`, a future expiry and a test CVC. Use synthetic billing details. No real-money payment is made.
4. The return page stays pending until the signed webhook confirms payment. Open My Library and download the purchased PDF. Refreshing the success page cannot independently grant access.
5. Test cancellation and a declined test card, duplicate events and a full refund in the sandbox. Full refunds revoke future downloads; partial refunds retain access under the current development policy.

The app uses a buyer-scoped checkout attempt ID. Retrying one request returns the same pending order/session, including after a lost Stripe response. A second buyer cannot reuse someone else's order. Original price/editions and Stripe request parameters are retained for retries. A new purchase attempt is required after a completed/failed order.

## Secrets and hosting

For the eventual hosted testing environment, configure sandbox credentials through that host's private secret settings and register its HTTPS webhook destination. The local CLI listener cannot serve a stopped computer or substitute for hosted webhooks. Do not copy local test credentials into public repository files. Connect, live activation and Invoicing remain outside this test-mode step.

Sources: [Stripe sandboxes](https://docs.stripe.com/sandboxes), [Checkout fulfillment](https://docs.stripe.com/checkout/fulfillment), [Stripe CLI webhooks](https://docs.stripe.com/stripe-cli/use-cli#test-with-the-cli), [test cards](https://docs.stripe.com/testing), [API versioning](https://docs.stripe.com/api/versioning).
