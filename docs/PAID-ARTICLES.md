# Paid articles and narration

Readers purchase each paid article individually. Stripe remains in test mode. No existing production article is automatically repriced, unpublished or changed to paid.

## Reader journey

1. Browse articles and open a paid article's title, summary and explicitly entered public preview.
2. Sign in, or create and verify a reader account. The article return URL survives signup and password recovery.
3. Choose **Buy article - test checkout**. The backend selects the stored price and currency; the browser cannot supply a total.
4. Signed successful payment confirmation unlocks the article. Merely visiting the return page does not grant access.
5. Open **Account → My Articles → Read & listen**, or the paid order's reading link. The purchased edition includes the available language variants and protected narration.

Full refunds revoke text and narration access. Partial refunds retain it, consistent with the established book policy. Article text and audio references are snapshotted when Checkout starts; later edits or unpublishing do not replace a purchased edition.

## Admin workflow

1. Open **Admin → Articles → New entry**. New articles default to the paid option. Existing free articles retain their current setting.
2. Enter the slug, category and price in minor units (500 = 5.00), and choose a currency.
3. For each included language, enter its title/summary, a public preview and **Full article text (protected)**.
4. With the paid option selected, upload narration using the existing MP3/WAV/M4A upload control. It now uses the private article upload endpoint. Select the Urdu tab to upload Urdu narration separately.
5. Save, preview and publish. Published paid articles require a price, full text and private narration for every included language.

When converting a free article, re-upload its narration after enabling the paid setting. Existing public recordings or external audio links cannot become private simply by hiding their URLs; they are rejected for paid publication. An article can remain free when the paid option is disabled; it then needs public narration for publication.

## API and access boundaries

- `POST /api/v1/payments/checkout` accepts **either** `{articleId, attemptId}` or the existing `{bookId, attemptId}` shape. Prices remain server-owned. An attempt cannot be reused for another item.
- `GET /api/v1/articles/:id/access`: signed-in reader ownership status only.
- `GET /api/v1/articles/:id/read`: verified purchaser's snapshotted full text and protected narration links.
- `GET /api/v1/articles/:id/narration/:language`: verified, paid access, including range/seek support; private/no-store caching.
- `GET /api/v1/articles/purchases`: own paid articles only, with pagination and title metadata rather than full text.
- `POST /api/v1/admin/uploads/article-narration/:language`: authorized staff and CSRF protected; validated/transcoded private recording upload. Staff access enforces the account's current two-factor preference.
- Staff can audition draft narration through the protected article endpoint with `preview=1`, which requires current staff permissions and the same two-factor policy as the admin routes. An explicit self-service opt-out is supported; a reader cannot use that flag to bypass payment. See [Account security](ACCOUNT-SECURITY.md).

Public catalogue/detail responses strip full paid text and audio URLs. Public search does not match protected article body text. The public narration URL rejects private recordings, even when the filename is known. Private snapshots use the new MongoDB `article_editions` collection and article orders use `article_id`; existing book orders and downloads retain their prior format.

## Existing content and operational limits

Set and publish a price for each existing article that should become paid. No price is guessed, and no production data is automatically converted. Approved narration must be supplied by the owner. Refund initiation and live Stripe activation remain separate release work; signed refund-event access changes are implemented.

## Verification

61 backend tests, 34 frontend tests and 14 browser tests pass; the production build passes. Added checks cover preview/search leakage, raw private audio denial, staff-only audition, signed payment access, audio seeking, wrong-user denial, repeat purchases, partial/full refund rules, immutable purchased editions, actual admin narration upload and paid publication. Browser Checkout uses an isolated test transport, so these results do not claim a new real Stripe card payment was completed. The local API was restarted and protected article endpoints return 401 to guests.
