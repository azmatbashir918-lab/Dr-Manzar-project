# Urdu website review — 12 November 2026

The Urdu interface has been checked and corrected across public, reader and admin surfaces. Testing uses an isolated MongoDB database for account, purchase and publishing actions; the actual localhost site was checked separately with read-only public navigation.

## Changes

- Translated the header wordmark, catalogue eyebrow, footer language label and browser page titles.
- Translated standard categories (including Ghazal), admin roles, publication states, enquiry types and edition-language labels. Stored category values and filter URLs are unchanged. Custom editorial categories remain author-provided content.
- Corrected article purchase and order-confirmation wording to point to **My Articles**, rather than the book library.
- Added Urdu guidance for common authentication, code, download, checkout and publication errors. Per-language narration readiness errors identify the affected language.
- Added missing-translation notices on catalogue/account cards and preserved the correct direction/font for original English text.
- Improved Nastaliq spacing in controls and cards, localized admin revision dates, fixed a clipped mobile admin heading and kept email/password/URL fields left-to-right.
- Added a proper heading to the guest account page.

## Coverage

The dedicated Urdu browser checks cover 78 route/viewport combinations: public pages at 1440px and 320px, reader account tabs, private library, book and article orders, purchased articles, and all eight admin sections. Additional interactions cover category filtering, language switching, invalid sign-in, translation fallback, PDF download, and creating, previewing and publishing an Urdu draft.

Read-only checks of the actual localhost site covered 17 public pages at 390px, including its current book and article. All reported Urdu document language, RTL direction and no horizontal page overflow.

The screenshot gallery is at `output/urdu-audit/review.html`. Its account and staff screenshots contain disposable QA data. `public.json`, `reader.json` and `admin.json` record headings and remaining Latin-script lines so intentional language switches, file formats, currency codes, URLs and original-language content can be distinguished from interface omissions.

## Content still needed from the author

The actual local published book `my-first-book` and article `muskuriya` currently have no Urdu translation. Add approved Urdu titles, summaries, full text/preview and corresponding narration in the admin editor, save and publish. The interface reports unavailable translations rather than inventing literary text or playing English narration as Urdu.

The current local book uses a database-setup screenshot as its cover. Replace it with approved cover artwork. If the credentials shown in that uploaded image were real, rotate them; an uploaded public cover is public content.

No published blogs, videos or CMS pages were present in the local public content feed during this check. Their populated layouts were tested with fixtures; approved bilingual editorial content is still needed.

Browser-native media/file controls and Stripe-hosted checkout have their own localization behavior. The website's Urdu checks do not establish full accessibility certification or prove editorial translation quality for content that has not been supplied.

## Validation

- Frontend unit/component tests: 36 passed.
- Production frontend build: passed.
- Dedicated Urdu browser tests: all 4 passed, including the final broad run.
- Broad browser regression: 21 of 22 scenarios passed on the initial run; the last audio-control scenario timed out. A follow-up run of accessibility and all four user-story scenarios passed (5/5), including the audio case in 2.7 seconds. All 22 scenarios have therefore been verified, with that rerun recorded rather than reporting a clean first run.
- Expanded accessibility recheck after correcting the enquiries heading: 51 pages, including 31 Urdu pages, with zero reported violations across the configured Axe WCAG/best-practice checks.
- The initial broad-run report is preserved at `output/urdu-audit/full-regression-report/index.html`. The successful follow-up is at `output/redesign/report/index.html`; scan details are in `output/qa/accessibility.json`.
