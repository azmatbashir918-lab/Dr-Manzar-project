# Website QA and next-development handoff

Audit period: 11?12 November 2026 (Asia/Karachi).

## Readiness decision

Subsequent feature update: individual paid articles and private narration have now been implemented and verified. See `PAID-ARTICLES.md` for the changed reader/admin journeys and updated test evidence (61 backend, 34 frontend, 14 browser checks). Earlier counts below describe the original audit snapshot. Existing published articles still require an explicitly configured price and private narration before being published as paid.

The implemented digital-book, editorial and registered-reader baseline is the scope under test. This is a development-readiness audit, not approval for public launch. The original SRS v1.1 contains additional store, engagement and operational requirements that remain unfinished. The later dark-library redesign supersedes its original cream/burgundy visual reference; registered, verified checkout is the currently implemented purchase rule.

Production records, credentials and uploaded media are not reset or replaced. Browser tests use `backend/scripts/redesign-preview.js`: a disposable local MongoDB replica set, clearly labelled QA content, synthetic accounts, a local test mailbox and a stubbed Stripe destination. The stub validates the website handoff; it does not prove a new payment was completed at Stripe or that Resend delivered a real email.

## Issues fixed in this audit

| Finding | Correction / regression coverage |
| --- | --- |
| Library sign-in discarded the intended destination | Preserve `/en/library` or `/ur/library` through sign-in. |
| Guest account links lost the selected account tab | Preserve the path and query in the sign-in return URL. |
| Guest order details displayed an API error without a recovery action | Show a sign-in action, preserve the order URL, and do not request protected order data until authenticated. |
| Expired checkout session left the customer on a generic error | Return HTTP 401 failures to sign-in, preserving the selected book; never start a purchase automatically after authentication. |
| An earlier pending checkout could be resumed after another purchase granted ownership | Apply the active-entitlement check before returning an existing Checkout URL. Covered by a real MongoDB integration test. |
| Search dialog lacked an accessible name | Associate its dialog with the visible search heading; keyboard Escape is tested. |
| Small fallback-cover text failed contrast | Increase caption contrast and opacity; retain the literary palette. |
| Catalogue headings skipped a level | Add a semantic collection heading before book/article cards. |
| Standalone signed-in library had no primary page heading | Add its H1 while retaining reusable library sections. |
| Biography fallback could identify English narration as Urdu | Mark the original biography language/direction and pass the actual narration language to the player. |
| Development/privacy and PDF-upload help contained obsolete statements | Describe the configured database/email provider and confirmed-purchase download rule. |

## User-story coverage and SRS mapping

“Verified” means covered within the implemented development baseline. “Partial” identifies a real remaining requirement, not a passing test for an absent feature.

| SRS | User story / feature | Status and scope |
| --- | --- | --- |
| FR-01 | English/Urdu routes, equivalent-page switching and RTL | Verified in browser and component tests. |
| FR-02 | Translated interfaces and honest content fallbacks | Partial: interface is bilingual; complete API/provider error-message localization still needs work. |
| FR-03 | Discover real books, covers, descriptions, prices and samples | Verified for published digital-book catalogue/detail. Approved production assets remain an editorial dependency. |
| FR-04 | Search published work by text/category, sort and paginate | Verified against real API fixtures in both scripts. Drafts stay excluded. |
| FR-05–07 | Narration, controls, language handling and publishing readiness | Verified on supplied content narration; catalogue-introduction narration and real recording coverage remain partial. Audio failure must not block reading. |
| FR-08 | Videos, shareable URLs, related content and social configuration | Partial: video links/routes work; related-content selection and comprehensive social-link configuration remain. |
| FR-09 | Owner controls staff roles | Partial: backend role checks and staff MFA are enforced; full staff-role administration UI/workflow is not delivered. |
| FR-10 | Draft, preview, publish/unpublish and revision restore | Verified, including blogs. Scheduled publication is not implemented. |
| FR-11 | Author imagery, featured content and site configuration | Partial: portraits/editorial images, biography pages and featured books work; navigation/footer/social configuration is not a full CMS settings system. |
| FR-12 | Validated covers, audio and private PDF uploads, immutable purchased editions | Verified server-side and in publishing flows; byte-level upload progress is not implemented. |
| FR-13 | Price, format, stock, delivery and policy management | Partial: digital price/currency/availability; no physical-stock or shipping workflow. Approved policy content remains required. |
| FR-14 | Order operations, confirmations, dispatch and refunds | Partial: scoped order lists/status and refund-event access rules work; refund initiation, confirmation resend, dispatch and tracking are pending. |
| FR-15 | Contact and speaking enquiries | Verified submission, validation and admin access. Full enquiry progress management remains partial. |
| FR-16 | Newsletter consent, confirmation and unsubscribe | Pending. Marketing preference collection is present; newsletter delivery is explicitly coming soon. |
| FR-17 | Admin operational summaries | Partial: users, content, enquiries and order lists exist; aggregate financial/dashboard summaries remain. |
| FR-18–20 | Authoritative totals, hosted Checkout, signed and idempotent fulfilment | Verified by API tests and browser handoff. Live payments remain disabled; no new real Stripe card-payment verification in this audit. |
| FR-21 | Pending/failed/cancelled states and purchase recovery | Partial: order refresh/error handling and retry safety work; confirmation-email resend and a complete cancellation-recovery journey need a separate iteration. |
| FR-22 | Private purchased PDFs and expiring single-use access | Verified: correct owner/session, payment state, expiry, refund and immutable-edition checks. |
| FR-23 | Printed-book address, stock, shipping and tracking | Not implemented; digital-only current baseline. |
| FR-24 | Guest purchase recovery | Not in the current account-required checkout baseline. Guest checkout must be explicitly designed before implementation. |
| FR-25 | Staff refund request/review/initiation | Partial: signed refund events update access; initiation/review UI is pending. |
| FR-26 | Register, verify email, sign in/out and recover password | Verified API/component coverage plus complete browser OTP journey against a local synthetic mailbox. Real Resend delivery remains a separate provider test. |
| FR-27 | Own profile, library, orders and preferences | Verified within registered-reader baseline; no public role escalation. |
| FR-28–29 | Scoped reader administration and suspension | Verified server permissions/suspension/session revocation; richer search/related-record admin UI is partial. |
| FR-30 | Aggregate registration/language/interest statistics | Pending. |
| FR-31 | Verified linking of historical guest purchases | Not implemented; no guest-purchase merging or silent linking is performed. |

## Security and quality limits

- Automated tests check cookies/session revocation, CSRF, origin checks, MFA/recovery, authorization, upload validation, private downloads, paid-file isolation, webhook signatures, event order/idempotency, and suspended accounts. These checks do not replace an independent penetration test.
- Dependency audits cover the frontend and backend npm lockfiles. A zero-advisory result describes the registry snapshot at audit time, not a guarantee of security.
- Automated axe checks cover labels, structure, accessible dialogs and contrast on sampled public, Urdu, reader and staff pages. Manual assistive-technology review and all vendor-hosted interfaces remain outside complete conformance claims.
- Browser tests cover desktop/laptop/tablet/phone layouts and keyboard interactions. There is no field Core Web Vitals history or production-load test.
- Deployment HTTPS, backups/restore drills, operational alerts, retention/deletion/export processes, final policy approvals and live merchant eligibility are release work, not completed by this local test run.
- Search engine pre-rendering, complete per-content metadata, canonical/alternate links and sitemap need their own release iteration.
- Account email-change verification and account closure/export are not implemented. Do not present the disabled profile email field as a completed email-change workflow.

## Recommended next development order

1. Complete approved bilingual content, portrait/covers, recordings, contact information and legal policies; finish validation-message localization.
2. Complete digital-store operations: confirmation emails/resends, deliberate cancellation/retry handling, support/refund request and owner-reviewed refund initiation.
3. Implement newsletter double opt-in, unsubscribe/suppression and separate marketing consent lifecycle.
4. Complete staff/user/site settings, scheduling and operational summaries according to the confirmed scope.
5. Decide whether cart/print/guest checkout are actually needed before adding their shipping, stock and recovery requirements.
6. Implement release SEO/performance, monitoring, restricted backups and a restore drill. Review live Stripe eligibility/configuration and production security before launch.

## Reproducible checks

```powershell
# From the repository root
npm.cmd test --prefix frontend
npm.cmd run test:e2e --prefix frontend
npm.cmd run build --prefix frontend

# Existing compatible local test binary, from backend
$env:MONGOMS_SYSTEM_BINARY = (Resolve-Path 'tools/mongodb/mongod.exe').Path
npm.cmd test
```

Browser checks require installed Chrome and use dedicated ports 5188/8188. The test mailbox under `output/qa/mailbox.json` contains synthetic test codes only and is ignored by Git. Do not adapt that mailbox into production authentication. Browser reports/screenshots are under `output/redesign`; the accessibility and dependency results are under `output/qa`.


## Read-only check against current configured content

The local frontend and API were started successfully and the public catalogue endpoints returned HTTP 200. The configured database currently exposes one published book and one published article, both English-only with English narration. The book has a cover and digital availability enabled. No blogs, videos, biography/contact or policy pages are currently published. Required Urdu translations/recordings and approved editorial/policy content are therefore real content-readiness gaps, even though the corresponding bilingual code paths pass isolated tests. No database records were added or edited during this live read-only check.

## Confirmed automated evidence

- Backend: 57 passing tests against an isolated MongoDB replica set.
- Frontend: 31 passing component/interaction tests.
- Production Vite build passes; no secret-key/connection-string patterns were found in its generated frontend assets.
- npm dependency audits report zero advisories for frontend and backend at this audit snapshot.
- `.env`, runtime data and synthetic test mailbox remain ignored by Git.
- Browser QA uses a dedicated Vite cache and disables HMR only in the QA server. Normal local development retains hot reload. This prevents another test/build process from reloading pages during accessibility analysis.

- Final accessibility scan: 22 sampled public, reader and staff pages; zero automated violations for the selected WCAG 2/2.1/2.2 A/AA and best-practice rules. This remains automated sampling, not an exhaustive conformance certification.
- Responsive screenshots: 92 images covering 320/375/390 phones, tablet, laptop, desktop, English and Urdu, plus transactional and admin surfaces.

- Final combined browser run: all 11 tests pass (including the accessibility audit and 10 functional/responsive journeys). Test evidence is in `output/redesign/report/index.html`; review gallery is `output/qa/review.html`.
