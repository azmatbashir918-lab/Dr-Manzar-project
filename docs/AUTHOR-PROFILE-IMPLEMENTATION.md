# Author Profile Management — local implementation review

Status: implemented and tested locally on `feature/author-profile-management`, based on `develop` commit `7f60ea4`. No merge, push or deployment is authorized or has been performed. This report describes source and isolated test results, not a live feature rollout.

## Access and editing workflow

Sign in at `/admin/login`, open the dashboard and choose **Author Profile**. The dedicated route is `/admin/author-profile?lang=en` or `/admin/author-profile?lang=ur`. The administrator's personal account profile remains separately available at `/admin/profile`.

The editor loads the existing About draft automatically, including existing English/Urdu title, summary, body, narration and photograph. It creates nothing on mount. When no About record exists, the first explicit save creates it through the existing Pages API. An existing About entry in the generic Pages list opens the dedicated editor.

Each content-language tab edits its own display name, introduction, biography heading/body, qualifications, professional experience, literary contributions, achievements and optional narration. Blank names use the exact defaults:

- English: **Dr/Surgeon Manzar Ul Haque**
- Urdu: **جراح منظر الحق**

The editor keeps content-language selection separate from the admin interface-language toggle. A missing translation is not silently replaced with a different language's author name. The existing public biography-text fallback remains available.

Save draft, preview both languages, publish, unpublish and restore revisions all use the existing content workflow. A restore creates a draft and requires explicit publishing before public changes appear. Dirty fields are not overwritten by background public-profile refreshes. A browser unload warning covers unsaved edits; save before leaving through internal dashboard navigation.

## Existing data model and APIs reused

No new collection, database, environment variable, deployment mode or dependency was added. The canonical document remains `content`, `kind: pages`, with the protected `about` slug. Existing `payload`, `published_payload`, revisions and audit records retain their roles.

Additive optional fields on each `translations.en` / `translations.ur` variant:

| Field | Limit |
|---|---|
| `authorName` | 250 characters; blank uses the language default |
| `qualifications` | 10,000 characters |
| `professionalExperience` | 10,000 characters |
| `literaryContributions` | 10,000 characters |
| `achievements` | 10,000 characters |

Existing `title`, `summary`, `body`, `audioUrl` and top-level `coverUrl` remain in place. The existing 256 KiB JSON request-size limit still applies to the whole request, independently of individual field limits. Text renders as React text, not injected HTML.

| Operation | API |
|---|---|
| Read public approved information | `GET /api/v1/content/pages/about` |
| Load the canonical private draft | `GET /api/v1/admin/content/pages/about` — new read-only lookup over the existing collection |
| Create when absent | `POST /api/v1/admin/content/pages` |
| Save draft | `PUT /api/v1/admin/content/:id` |
| Preview / readiness | `GET /api/v1/admin/content/:id/preview` |
| Publish / unpublish | `POST /api/v1/admin/content/:id/publish` or `/unpublish` |
| Revision history / restore | Existing `/api/v1/admin/content/:id/revisions` routes |
| Photograph upload | Existing `POST /api/v1/admin/uploads/covers` |
| Optional narration upload | Existing `POST /api/v1/admin/uploads/narration/:language` |

The new lookup checks draft and published slugs, so it can locate an older About record whose draft address had previously been changed. Saving through the dedicated editor restores its canonical `about` address. If multiple legacy records claim that address, the editor fails safely with 409 rather than choosing or overwriting a record. Creation also checks for an existing draft or published About entry, in addition to existing unique indexes.

The backend rejects renaming a canonical About record, including through the generic content API. Revision restore keeps its address `about`. No content-delete endpoint was introduced; attempted deletion remains unavailable and leaves the record intact. Unpublish retains the draft, revisions and stored images.

## Narration and access security

Narration is optional only when the server-controlled content kind is `pages` and the slug is `about`. Books/articles/blogs/videos and unrelated pages retain their existing narration validation. Author-only structured fields are rejected on unrelated content. An absent optional biography recording does not display an unfinished narration warning on the About page.

The new admin lookup/editor uses existing verified owner/editor permissions and the existing MFA policy. Writes use existing CSRF protection, rate limits, audit logging and MongoDB transactions. No authentication, database-scope, Stripe or deployment-mode safeguards were changed. No real database or deployment credentials were loaded for feature tests.

## Photograph behaviour and persistence

The same portrait is shared by both content languages. JPEG, PNG and WebP inputs retain the current 5 MiB original-file limit and 24-megapixel limit. A 4:5 crop preview provides keyboard-accessible zoom, horizontal position and vertical position controls. The browser exports the crop and uploads it through the existing validated image pipeline. Exported MIME type determines its filename, including PNG fallback when a browser cannot export WebP. Output is bounded and normalized by the existing server-side Sharp handler.

Users can replace the photograph, adjust the current stored image's crop, cancel a pending crop or remove the photograph from the draft. Saving/publishing is blocked while a crop is pending. External image URLs may need their original file uploaded again because browser CORS/CSP can prevent downloading them for cropping; no security policy was relaxed to work around this.

Removal clears the published reference after explicit publication. It deliberately does not erase stored files or break images referenced by previous revisions or other content. **Uploads remain publicly retrievable immediately**, as in the existing media system; removing/unpublishing a reference does not revoke the old URL. Permanent erasure/orphan cleanup is outside this feature.

Local filesystem storage continues to work across independent API instances using the same data directory. Hosted `MEDIA_STORAGE=mongodb` continues using the existing `media` GridFS bucket; deletion of the disposable filesystem cache is recovered from GridFS. No new storage service, environment setting or data migration is required.

## Public website integration and design

`author-profile.js` centralizes exact default names and structured-field labels. `AuthorProvider` retrieves only the published About snapshot. The wordmark, homepage hero and author introduction, About page, footer, catalogue author references, placeholder cover bylines and browser titles use that published profile. Browser description metadata also updates from published information. Existing biography prose, biography headings and text embedded in images/book covers are not automatically rewritten.

No public artwork, fonts, page composition or language-toggle design was replaced. New structured sections use the existing reading surface and typography. Narrow CSS additions handle long author names and style the dedicated admin editor. Static HTML uses a generic library title/description; runtime metadata is populated by React. This remains the existing SPA, not a new server-rendered/SEO architecture.

Public data refreshes on navigation, focus/visibility, publication events and cross-tab timestamp notifications. Browser storage contains only a notification timestamp, not profile data or credentials. Cross-tab updates were verified on an already-open page without reload/redeployment. When storage is unavailable, revisiting/focusing the page provides a refresh path. Ordinary API clients publishing outside this frontend require public refetch/revisit; no new WebSocket service was introduced.

## Verification

All data-changing tests used disposable local MongoDB replica sets and generated test photographs. No Atlas records, roles or credentials were changed.

| Check | Result |
|---|---|
| Frontend production build | Passed; existing React Router `use client` warning is non-fatal |
| Frontend unit/SSR suite | 43/43 passed |
| Complete backend/security suite | 94/94 passed |
| Additional local filesystem-persistence test | 1/1 passed |
| Dedicated author API lifecycle/media tests | 3/3 passed; included in the backend total |
| Full browser regression run | 47 cases executed; 45 initially passed, two issues corrected and successfully rerun |
| Corrected accessibility + author cases | 2/2 passed |
| Final production-bundle author + public-authentication flows | 2/2 passed, including browser PNG export fallback |
| Diff whitespace check | Passed |

The accessibility failure was low contrast on the new sidebar link, corrected with an explicit theme-compatible dark foreground. The author test failure counted the decorative feather image as a portrait after removal; its assertion now checks only the portrait element. No known failures remain. The final author test also scans the dedicated editor with axe WCAG checks.

Coverage includes independent English/Urdu names and content; legacy auto-loading and record-ID preservation; draft/live isolation; optional narration limited to About; unrelated narration rejection; permissions/MFA/CSRF; protected slug and duplicate prevention; revisions/restore; all three input image formats; oversized rejection; crop bounds/ratio; crop/replacement/removal; retained media; local persistence; GridFS recovery; dynamic header/hero/footer/title/description changes; cross-tab publication; and desktop/tablet/phone overflow checks. Existing reader, purchase, OTP, admin and language-design regressions were exercised.

Reviewed generated screenshots:

- `output/author-profile/english-about.png`
- `output/author-profile/urdu-about.png`
- `output/author-profile/mobile-author-editor.png`

The solid-colour photographs in these screenshots are generated test fixtures, not shipped author images or published data.

## Deployment compatibility and risks — do not deploy yet

Read-only smoke checks of the current deployment returned health 200, English About HTML 200 and public About data 404 (`Content not found`). A private draft may exist; no authenticated live editing was performed. This local feature is not deployed and does not claim live end-to-end author editing success.

If approved later, release the compatible backend first, then the frontend on the same existing development services. Existing frontend requests remain supported; legacy content without new optional fields remains valid. The current generic editor's payload handling retains additive translation fields. A new frontend on an old backend disables author editing when the canonical lookup is unsupported, rather than treating an unknown route as an empty profile and creating a duplicate.

Risks requiring review:

1. The previous strict backend schema rejects the new fields. Do not release the frontend first or blindly roll the backend back after new fields have been saved.
2. Existing records with ambiguous About identities require deliberate review; this feature does not merge or delete them automatically.
3. Existing third-party image URLs may not be directly crop-editable; reupload is the safe fallback.
4. Removed image URLs remain accessible for revision/reference preservation. This is not a permanent media-deletion feature.
5. MongoDB connectivity, role configuration, the existing GridFS mode, ffmpeg availability for optional narration and secure production cookies remain existing deployment prerequisites. This feature does not alter those settings.
6. Source merges are most likely to overlap in `backend/src/app.js`, `schemas.js`, `frontend/src/admin.jsx`, `admin-portal.jsx`, `editorial.jsx`, `ui.jsx` and `main.jsx`. Reconcile CMS, auth and theme work carefully; new feature modules are mostly additive.
7. The pre-existing uncommitted `frontend/vercel.json` formatting edit was preserved byte-for-byte and is not part of the feature implementation. Its SHA-256 remained `67B0E7D5D38061D9BD8599C24083D2E22DFE7085FBA92FD6F8D7A8441A435E1D`.

No environment, MongoDB credentials, Vercel configuration, Render configuration or main-branch files were changed by this implementation.

## Rollback plan

Before an approved release, record the existing About document ID, approved revision, live payload and media references through the existing protected tools/backups. Keep the existing deployment artifacts and media backups. This report does not perform a backup or modify live data.

For a content rollback after release, use **Author Profile → Revisions → Restore as draft → Preview → Publish**. Restoring a draft alone does not change the public version. The same record ID and protected address are retained, and previous image files remain usable.

For a UI rollback, restore the previous frontend artifact while retaining the compatible backend. Older clients ignore the new display fields and retain their existing content paths. Keep the additive backend/schema support while any saved documents contain author fields or published biographies omit narration. A full backend downgrade needs a separately reviewed compatibility/data plan; do not delete fields, records or media merely to satisfy an older strict schema.

For a pre-release source rollback, retain the local feature branch/review commit and continue using unchanged `develop`. Preserve the unrelated Vercel working-tree edit separately when switching. Do not use `reset --hard`, broad clean commands or database replacement. No remote revert or deployment is needed because this work has not been pushed or deployed.
