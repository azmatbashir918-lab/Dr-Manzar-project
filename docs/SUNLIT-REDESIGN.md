# Sunlit literary library redesign

## Existing project inventory

This is the existing React 19/Vite application with React Router, an Express/Node backend and MongoDB. No database or authentication migration is part of this visual update. A frontend checkpoint is saved at `backups/redesign-checkpoints/before-sunlit-redesign-20261113.zip`.

| Surface | Existing routes/features to preserve |
| --- | --- |
| Shared layout | English/Urdu routing, LTR/RTL, language persistence, search dialog, account menu, role shortcuts, sign-out, connection state |
| Homepage | Published featured-book flag/feed with catalogue fallback; articles, blogs, vlogs and approved About CMS content |
| Catalogues | `/books`, `/articles`, `/blogs`, `/videos`; search query, language-aware sorting, categories, pagination |
| Reading pages | `/books/:slug`, `/articles/:slug`, `/blogs/:slug`, `/videos/:slug`, `/pages/:slug`; original-language fallback, narration, excerpts, video links |
| Paid articles | Public preview, per-article purchase, owned access, `/articles/purchased/:id`, private narration, immutable purchased editions |
| Author/contact | `/about`, `/contact`; approved CMS portrait/biography, configured contact fields, working enquiry form |
| Authentication | `/sign-in`, `/sign-up`, `/forgot-password`, `/verify-email`, `/reset-password`; OTP, MFA/recovery, return destinations |
| Reader account | `/account` overview, books, library, purchased articles, orders and profile tabs; profile updates, ownership checks, direct checkout |
| Purchases | Existing Stripe test Checkout redirect; `/orders/:id`, payment confirmation and status polling; private PDF download links |
| Admin | Owner/editor permissions, MFA, books/articles/blogs/pages/videos editing, featured flag, covers/audio/private PDFs, preview, publication and revision restore; owner reader/order records, enquiries |
| Other | Guest guards, forbidden/missing content, loading/error/empty states, reduced motion and keyboard controls |

There are no existing cart or newsletter subscription endpoints/pages. Keep the current direct-purchase journey and clearly marked newsletter availability instead of adding nonfunctional forms. Community statistics must not expose reader records or invent a count.

## Design implementation

Cream parchment (`#FFF4E2`), antique gold (`#C58A45`), warm brown (`#5B2C16`), burgundy (`#651F17`), ivory (`#FFF9EF`) and dark ink (`#321C15`). Preserve the established readable English/Urdu type scale and authentic Nastaliq. Use ornamental framing, a bright library hero, clean reading surfaces and a warm bookshelf footer.

Homepage order: header, hero, live public-content statistics, featured carousel, author, articles, blogs/vlogs, existing reader/newsletter area, footer. Counts use the existing published-content API `total`; the community tile is an invitation, not an invented number. Featured items continue to use the saved admin flag, with catalogue fallback.

Generated imagery is decorative scenery only. Real database titles, covers, prices and purchase availability remain the source for book cards. The approved CMS image remains the source for an author portrait; if missing, retain the literary illustration rather than invent a likeness.

No deployment is authorized by this brief. Changes remain local for review.

## Handoff details

- Shared theme: `frontend/src/sunlit.css`, loaded after the existing readability scale. Public reading, account, authentication, dialog and admin surfaces all use the same parchment/ink palette.
- Carousel: `frontend/src/featured-carousel.jsx`; responsive five/four/three/phone card widths, live featured selections, arrows, indicators, RTL scroll direction, keyboard controls and reduced-motion support. Small collections are centered; extra books are never invented to fill the shelf.
- Images: `frontend/public/images/sunlit/library-hero.webp` (184,130 bytes) and `antique-bookshelf.webp` (295,236 bytes). Generated decorative scenery uses the built-in image tool; original PNGs and prompts are retained in `output/imagegen/sunlit` and `docs/sunlit-image-prompts.md`. Existing article/manuscript/letter imagery is reused for the other scenes.
- Footer: approved public contact variables remain supported; optional HTTPS social profiles can be configured using the new public example variables. Empty details are not fabricated.
- Language persistence: explicit `/en` and `/ur` routes remain authoritative; `/` now remembers the last selected language, with English as the default when no preference is available.
- Newsletter/cart scope: no subscription or cart API existed. Their absence is not hidden behind a fake signup or checkout form. Existing account registration and direct Stripe test checkout remain operational.
- Local live feed checked during this update: one published book, one article, zero vlogs. The homepage shows these real totals. Isolated screenshot fixtures contain more content solely to test layouts and carousel paging.
- The actual local `/content/pages/about` response was 404: no published About biography/portrait was available. The author panel therefore retains a literary illustration. Publish approved biography text and the real author photograph through the About CMS entry to populate it.

## Review artifacts and validation

`output/sunlit/review.html` collects reference compositions and account/admin screenshots. `output/sunlit/local-checks.json` records read-only checks against the actual localhost application. QA screenshots show disposable test content; production editorial records and accounts were not modified.

The current package scripts provide build, frontend tests, backend tests and Playwright browser tests; there is no configured lint script. Accessibility results are written to `output/qa/accessibility.json`. The successful accessibility/payment browser report is retained at `output/sunlit/accessibility-payment-report/index.html`; the remaining browser report is at `output/redesign/report/index.html`.

Final verification: frontend tests **36/36**, MongoDB API tests **61/61**, and browser scenarios **29/29** passed across the final accessibility/payment run (4) and remaining UI/flow run (25). Axe scanned **51 pages with zero reported violations**. The 132 readability combinations passed, including Urdu admin screens and doubled base text size. The production build passed; CSS gzip is 23.73 kB and JavaScript gzip is 129.64 kB. These checks establish the tested development behavior, not a production launch or a full accessibility certification.

## Header and footer refinement

The masthead now follows the dark library reference: espresso glass over a subtle library backdrop, ivory lettering, a gold feather and burgundy/gold active underline. The mobile navigation uses the same dark palette; account dropdowns remain readable parchment. Focus rings adapt to the dark masthead and light dropdowns.

The footer retains parchment and antique-book imagery, with the artwork confined to a decorative bottom band. Navigation, contact text and copyright sit above the band on clear parchment. Preview: `output/header-footer/review.html` (12 actual localhost captures across English/Urdu and 390/1024/1440px).

Refinement validation: all four account-menu tests plus the accessibility audit passed (5 browser tests total), with zero reported issues across 51 scanned pages. The production build passed. No backend behavior changed and nothing was deployed.
