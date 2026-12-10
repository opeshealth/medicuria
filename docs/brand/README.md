# Medicuria brand files

The default Medicuria logo and seal. Every file has a transparent background.

| File | Use |
| --- | --- |
| `medicuria-mark*.svg/.png` | The leaf mark: blue, navy, and reversed (white leaf) for dark backgrounds |
| `medicuria-logo*.svg/.png` | Mark with the name; `-ihis` adds "Integrated Hospital Information System"; `-reversed` is for dark backgrounds |
| `medicuria-seal*.svg/.png` | The default Medicuria seal: blue, navy, reversed (white) |
| `medicuria-seal-douala-cm.svg/.png` | The default seal with the city line Douala-CM |
| `example-hospital-seal.svg/.png` | How a hospital's seal looks: its name around the top and its city under IHIS |

Colours: ink navy `#0A2540`, clinical blue `#0B5FA5`, care teal `#12A594` (accent only), mist `#F3F7F9`.
Type: the name and the "Integrated Hospital Information System" line are set in Inter, the platform's own typeface (SemiBold for the name, Medium for the line), stored as outlines so every copy looks the same without the font installed. Regenerate them with `python tools/generate_brand_wordmark.py` (needs fonttools and brotli). The M mark is drawn, not typed. The seal lettering is Inter SemiBold too, embedded in each seal file (Latin letters with French accents) because a seal carries each hospital's own name.

## Where the artwork comes from

`apps/web/lib/brand/marks.mjs` draws everything. `node tools/generate_brand_assets.mjs` rewrites the SVG files here; the PNG copies are those
SVG files rendered at 1024 pixels (logos 1360 by 320) with a transparent background.

## Each hospital's seal

In Facility settings (M29) a hospital sets its name and its city, and may upload a seal of its own (PNG with a transparent background, 64 KB at most).
With no upload, prints carry the default Medicuria seal drawn with that hospital's name and city. The seal is decorative: it does not state that a
record was verified or certified.
