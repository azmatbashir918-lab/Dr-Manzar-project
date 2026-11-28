# Literary library redesign

## Checkpoint and scope

Before editing, source, tests, package manifests and existing documentation were archived under `backups/redesign-checkpoints/before-literary-redesign-20261110-193148.zip`. Secrets, media, production data and Git history were not copied or changed.

Existing stack: React 19, React Router 7, Vite; Express/Node, native MongoDB, session/CSRF authentication, staff MFA, Resend email OTP, Stripe test Checkout and signed webhooks. Preserve all existing paths and bilingual behavior. No deployment is part of this local review.

## Route inventory / implementation checklist

- [x] `/en`, `/ur`: cinematic library hero, actual featured books carousel, author introduction, articles, blogs, vlogs, reader signup.
- [x] `/books`: illuminated shelf composition, actual covers, category/search/sort/pagination.
- [x] `/books/:slug`: cover, synopsis, audio, excerpt and existing purchase action.
- [x] `/articles`, `/articles/:slug`: manuscript composition; readable editorial article body.
- [x] `/blogs`, `/blogs/:slug`: new typewriter composition and working admin-published content.
- [x] `/videos`, `/videos/:slug`: retain vlogs/media and existing links.
- [x] `/about`: approved published biography and photo only; no invented portrait, timeline or achievements.
- [x] `/contact`: sealed-letter composition, existing enquiry API and configured contact details only.
- [x] `/pages/:slug`: informational/legal content uses the editorial reading layout.
- [x] `/sign-in`, `/sign-up`, `/forgot-password`, `/verify-email`, `/reset-password`: branded forms, OTP/MFA and return journeys intact.
- [x] `/account` all five tabs, `/library`, `/orders/:id`: dark brand, clear transactional states, secure private downloads.
- [x] `/admin` all sections, editor, preview modal and revisions: readable brand palette; authorization intact.
- [x] Unknown paths, loading, empty, error and success states.
- [x] Navigation, footer, search, RTL, phone layouts, reduced motion and keyboard focus.
- [x] Automated functional regression, real-browser screenshots, responsive overflow checks.

Existing limitations remain explicit: no cart (single-book Checkout is the established purchase flow), newsletter delivery is not implemented, real payments remain disabled, and author assets/contact policies require approved content. The redesign does not add fictional content or a decorative substitute for these services.

## Visual rules

Near-black `#0B0908`, espresso `#1A110D`, antique gold `#C49A62`, parchment `#E8D6B8`, ivory `#F3E8D8`, burgundy `#742A20`. Classical serif + Urdu Nastaliq. Decorative imagery is separate from real book covers and author identity. Animation never overlays reading text; support reduced motion and non-JavaScript visibility.


## Verification results

- 56 backend MongoDB tests passed, including new blog authorization/draft/publish and catalogue search/category/sort/paging cases.
- 31 frontend tests passed, covering bilingual pages, OTP/MFA, account navigation and Checkout behavior.
- Six Playwright journeys passed in installed Chrome with 86 screenshots. Desktop public routes, 375/390 phones, 768 tablet, 1024 laptop, Urdu RTL, account tabs, auth/recovery, library downloads, paid-order status, admin sections, preview/publish, contact submission and search were exercised.
- Production Vite build passed. Screenshots were visually inspected and the masthead layout and selected-language tab contrast were corrected.
- Browser fixtures run only in an isolated local MongoDB replica set, with synthetic QA content and test Checkout transport. They never use .env, Atlas, Resend, or real Stripe keys. This browser test is not a new live Stripe payment verification.
- Screenshot gallery: output/redesign/review.html. Detailed browser report: output/redesign/report/index.html.

## Content configuration

Publish a page with slug `about` for approved author introduction and biography. Its uploaded editorial image supplies the portrait; no photograph is generated. Publish a `contact` page for approved contact text, or set the optional public VITE_PUBLIC_CONTACT_EMAIL, VITE_PUBLIC_CONTACT_PHONE and VITE_PUBLIC_CONTACT_LOCATION values documented in frontend/.env.example and restart Vite. Blog/article/page editors now support uploaded editorial images. All submitted image URLs continue through existing validation.

Existing limitations remain: no cart has been added; single-book Checkout stays in place. No real Stripe activation, newsletter email service, invented biography/timeline/achievements, or deployment was added. Missing approved content is explicitly shown or omitted instead of fabricated.
