# English ornate theme rollout

Implemented only for English (`html[lang=en]`) in `frontend/src/english-ornate.css`. Urdu presentation and typography remain unchanged; a browser comparison disables/enables the new stylesheet on Urdu Home, Books and Sign-in at desktop/phone widths and checks identical computed styles and layout.

## Design

- Gold-framed antique header and burgundy active navigation.
- Existing library/lantern hero with stronger readable text contrast.
- Floral illuminated-parchment page background, engraved corner motifs and a faint reusable damask pattern.
- Framed statistics, featured books and editorial sections; all totals and content still come from the API.
- Illustrated author, journal/media, newsletter and footer areas.
- Decorated catalogue/detail scenes, quiet reading sheets, contact and authentication panels.
- Subtle patterns for reader account, library, orders, forms and English administration; existing navigation and controls are retained.
- No new font downloads: English retains the existing literary heading/body system. Urdu fonts will be reviewed separately in the later Urdu phase.

The new main background is a 194 KB WebP. Reusable SVG details are lightweight and decorative, with pointer events disabled on overlays. Production headings, copy and controls remain selectable HTML. No fictional publications or statistics are added.

## Functional correction found during verification

Browser testing exposed a logout navigation race between clearing account state and the protected-account redirect. Logout now clears identity and navigates in one React transition, through the existing shared authentication provider inside BrowserRouter. API authentication and roles are unchanged; errors still allow logout retry.

No backend, payment configuration, database content or production deployment is changed by this design rollout.

## Final verification

- Frontend: 37/37 tests and the final production build passed.
- Browser: all 42 unique scenarios verified across the broad run and the successful five-scenario rerun. The initial run exposed the corrected logout race, a render-timing issue in the accessibility harness, and prolonged execution-pause timeouts. All affected checks passed in the fresh run.
- Accessibility: 53 pages, zero violations.
- Readability: 76 public and 60 reader/admin language/width combinations; no small-text, dark-control or horizontal-overflow findings.
- Urdu isolation: toggling the new stylesheet produces identical computed Urdu styles, typography and layout for Home, Books and Sign-in at desktop and phone sizes.
- Actual localhost smoke: English uses the new background; Urdu retains the previous background.

Review gallery: `output/english-ornate/review.html`. Current successful rerun report: `output/redesign/report/index.html`; preserved initial broad report: `output/english-ornate/broad-report/index.html`. Urdu theme rollout remains a later phase and can reuse these assets with its own typography and RTL adjustments.
