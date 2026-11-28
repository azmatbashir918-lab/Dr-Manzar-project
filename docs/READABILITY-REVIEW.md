# Text readability update

The public pages, reader accounts and admin panel now share a readable text scale in `frontend/src/readability.css`, loaded after the theme styles. This prevents mobile and Urdu overrides from shrinking useful text.

| Text | English | Urdu |
| --- | --- | --- |
| Body copy, form fields, labels and buttons | 16px | 18px |
| Secondary labels, metadata, status badges and helper text | At least 14px | At least 16px |
| Long reading text | 18px | 20px |

Values are rem-based and grow with the browser's base text size. Urdu keeps generous Nastaliq line spacing. Headings retain their existing hierarchy; icon-only controls remain compact but have at least 48px of height.

The mobile header uses two rows, the navigation switches to a menu before labels become cramped, and phone book catalogues use one column. Account menus, category filters and admin actions have room to wrap. Removed an old forced font size that kept upload controls small.

The browser checks measure visible text on 132 route/language/viewport combinations across public, reader and all eight admin sections. They check minimum sizes and horizontal overflow. Additional checks cover account-menu navigation, widths from 320px to 1440px and a doubled browser base text size. Read-only localhost checks confirmed English fields at 16px and Urdu fields at 18px at 390px viewport width.

Screenshots and measurements: `output/readability/review.html`, `public.json`, `accounts.json`, and `local.json`. Account/admin screenshots use isolated QA content. These checks cover interface text, not lettering baked into uploaded book-cover images or third-party hosted payment pages.

Final validation: all seven targeted browser tests passed. All 132 measured combinations had zero undersized-text findings and zero horizontal page overflow. Menu positioning, intermediate viewport widths and doubled base text size passed. The production build passed.
