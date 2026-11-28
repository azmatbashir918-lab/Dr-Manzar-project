# Redesign image assets

Generated with the built-in `image_gen` tool on 2026-11-10. All four are decorative backgrounds inspired by the supplied six-panel design reference. No author portrait, biography, book cover, contact information, or content data was fabricated.

Original generated PNGs and WebP delivery variants are saved in `frontend/public/images/literary/`. WebP encoding uses quality 86 and preserves original dimensions; there is no crop, compositing, retouching, or semantic editing. All assets measure 1672 x 941 pixels, approximately 16:9. WebP delivery sizes are 134 KB (library), 163 KB (manuscript), 152 KB (typewriter), and 128 KB (letter), approximately 578 KB in total.

| Asset | Website URL | Role |
| --- | --- | --- |
| Library | `/images/literary/library-hero.webp` | Homepage hero, antique desk, lamp, leather books and quill |
| Manuscript | `/images/literary/article-manuscript.webp` | Article and editorial banner, fountain pen and manuscript |
| Typewriter | `/images/literary/blog-typewriter.webp` | Blog banner, typewriter and coffee |
| Sealed letter | `/images/literary/contact-letter.webp` | Contact banner, envelope with unlettered wax seal |

## Visual inspection

All four outputs inspected: consistent near-black/espresso/gold palette; ample dark left or upper-center space for readable UI text; no UI, logos, people, portrait, or legible fabricated book titles. Manuscript marks are abstract decorative ink. Keep body reading text separate from the imagery.

## Final prompt set

### library-hero

Use case: photorealistic-natural. Asset type: 16:9 wide cinematic website background, not a website screenshot. A photorealistic antique Urdu literary library at night, a weathered dark wooden writer's desk in the foreground, a stack of richly textured old leather bound books on the right, brass antique hanging lamp above the books glowing warm amber, white feather quill in a black inkpot. Arched library window and dark bookshelves in soft background. Composition follows premium classical literary atmosphere: right 60 percent detailed illuminated still life, left 40 percent very dark clean atmospheric negative space for ivory website title. Near black #0B0908, espresso #1A110D, antique gold #C49A62. Cinematic shadows, tactile leather, wood grain, warm lantern glow, editorial photography, refined and realistic. No people, no portrait, no legible writing, no titles, no watermarks, no logos, no UI, no border. Landscape 16:9.

### article-manuscript

Use case: photorealistic-natural. Asset type: 16:9 cinematic website background, not a website screenshot. Close-up of an elegant antique black and gold fountain pen diagonally crossing an aged parchment manuscript in the lower left foreground of a dark wooden Urdu writer's study. Unreadable abstract flowing ink marks on manuscript, no meaningful text. Warm amber sunlight enters an antique window at far right, softly illuminating edges of paper, dust motes, rich deep shadows and dark library books in background. Upper center and upper left reserved as dark clean negative space for website title. Photographic realism, luxurious classical editorial lighting. Near-black #0B0908 espresso #1A110D antique gold #C49A62 parchment #E8D6B8. No people, no portrait, no legible text, no logos, no UI, no watermarks, no border. Landscape 16:9.

### blog-typewriter

Use case: photorealistic-natural. Asset type: 16:9 cinematic website background, not a website screenshot. Antique black typewriter prominently on right side of warm dark wooden writer's desk in an old Urdu literary library; blank cream paper in typewriter, brass mechanical detail, old books and a gently steaming coffee cup to the lower middle, amber lamplight, dark bookshelves receding into shadows. Compose right 55 percent rich detailed still life, left 45 percent clean dark negative space for ivory website title. Fine tactile vintage textures, photorealistic, refined dramatic cinema lighting. Near black #0B0908 espresso #1A110D antique gold #C49A62 warm parchment #E8D6B8. No people, no portrait, no readable text, no UI, no watermarks, no logos, no border. Landscape 16:9.

### contact-letter

Use case: photorealistic-natural. Asset type: 16:9 cinematic website background, not a website screenshot. An antique parchment envelope with a deep burgundy wax seal lying on aged manuscript pages on right side of a dark walnut writing desk; gold and black fountain pen in lower right, a few dried delicate flowers behind envelope, warm amber side light, shadowy literary library background. Wax seal is a simple abstract unlettered seal. Compose right 60 percent detailed tactile still life, left 40 percent very dark clean negative space for ivory website title and contact form. Photorealistic classical editorial photography, warm cinematic shadows, near black #0B0908 espresso #1A110D antique gold #C49A62 warm parchment #E8D6B8 burgundy #742A20. No people, no portrait, no legible writing, no addresses, no logos, no UI, no watermark, no border. Landscape 16:9.

