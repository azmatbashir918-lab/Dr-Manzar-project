# Article membership implementation

## Chunk 1: membership data and article authorization

Implemented using the existing MongoDB users, sessions, published articles and purchase snapshots. There is no second authentication system or database.

The `memberships` collection holds one current membership per user, with a unique Stripe subscription ID. A record includes `user_id`, `plan: articles-monthly`, `livemode`, `stripe_subscription_id`, `status`, `last_paid_invoice_id`, `paid_period_start`, `paid_through`, `cancel_at_period_end`, and `revoked_at`. Times are Unix milliseconds. Records are not deleted with a TTL: expiry must deny access immediately without depending on background cleanup.

No public or administrative endpoint can grant or modify membership in this chunk. No record is seeded into the configured project database. Only disposable tests create example paid memberships. The next chunk will create/synchronize records from verified Stripe subscription and invoice events.

## Access rules

1. A valid individual purchase takes priority. It returns the saved purchased edition and its private narration, even if a membership expires or the public article is edited/unpublished. Existing full-refund rules still revoke that purchase.
2. Otherwise, membership grants access only to currently published paid articles and their narration. Drafts, unpublished articles, books, and private PDFs are excluded.
3. Membership access requires the known plan, test-mode data, an active/past-due status, a subscription ID, a paid-invoice reference, a started paid period, a future paid-through date, and no revocation. A status flag by itself is insufficient.
4. A scheduled cancellation retains access through the paid-through date. Past-due status does not extend that date. Canceled, unpaid, incomplete, paused, expired and revoked records cannot grant access.
5. Text and every protected audio request (including byte-range requests) enforce the same rule. Public previews and searches continue to hide paid bodies and private narration.
6. Membership access never creates an article purchase, order, book entitlement or purchased-edition snapshot. The Purchased Articles list remains for individually bought editions.

## API contract

- `GET /api/v1/memberships/me`: authenticated, verified account only; returns `active`, provider `status`, `plan`, `paidThrough`, `cancelAtPeriodEnd`, and `checkoutEnabled: false`. It returns no Stripe customer/subscription/invoice identifiers. Query parameters cannot select another account. Success/error responses use private/no-store caching.
- `GET /api/v1/articles/:id/access`: retains `owned` (individual purchase only) and adds `canRead` and `accessSource` (`purchase`, `membership`, or null).
- `GET /api/v1/articles/:id/read`: full content indicates `purchased` and `accessSource`; membership uses the current published edition, purchase uses its immutable saved edition.
- Existing narration routes authorize the same access sources. Purchase Checkout remains unchanged.

The React article page uses `canRead`, with backwards compatibility for the former `owned` response. Membership content is labelled in English/Urdu without claiming individual ownership. This chunk adds no subscription sales button or invented price.

## Remaining chunks

2. Stripe test Checkout and Billing: choose the monthly price/currency; configure recurring price, customer mapping, duplicate-checkout protection, signed/idempotent webhooks and reconciliation. Extend access only after confirmed invoice payment. Handle refunds, disputes, out-of-order events, failures and cancellation. Current Stripe configuration remains test-only.
3. Bilingual reader membership/billing screen, the two purchase options, subscription management through Stripe Customer Portal, renewal/expiry messaging, invoices and cancellation.
4. Owner subscription reporting/settings, future-price changes, complete recurring-payment and security regression coverage, and review before any live deployment.

Monthly pricing, currency and live billing are intentionally not configured. Membership scope follows the discussed proposal: all published paid articles and narrations, excluding books. Review this first chunk before continuing.

## Validation

New MongoDB integration coverage checks private status, account isolation, rejected self-assignment, unique indexes, text/audio access in both languages, paid-period expiry, cancellation, revocation, unpaid/incomplete status, payment-proof requirements, excluded books/drafts, unpublishing, purchased snapshots and refund fallback. Browser coverage checks paid membership, expired membership, protected narration, non-ownership and the existing one-time article checkout.

Completed checks: 73/73 backend tests, 37/37 frontend tests, 5/5 membership/article browser scenarios, and the final production build passed. The local API is running with the existing private configuration: health returns 200 and anonymous membership-status access returns 401. No real membership was activated and no Stripe billing resources were created. Browser results are available at `output/redesign/report/index.html`.
