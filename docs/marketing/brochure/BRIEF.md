# Medicuria product brochure: shared brief

Goal: a market-ready, 8-page A4 portrait brochure for hospital leaders, ministries of health and implementation partners in Africa. English and French, both complete. Four designers each own two pages. The pages must read as one document.

## Fixed inputs (do not change)

- Logo and seal: copies are in `shared/brand/`. Use `medicuria-logo.svg` (or `-reversed` on navy), `medicuria-mark*.svg`, `medicuria-seal.svg` (or `-navy`, `-reversed`). Never redraw, recolour, stretch, outline or add effects. Keep clear space equal to the height of the leaf mark. Logo no smaller than 28 mm wide, seal no smaller than 18 mm.
- Colours: navy `#0A2540`, clinical blue `#0B5FA5`, care teal `#12A594` (accent only, never for body text), mist `#F3F7F9`, white. Nothing else except tints of these and the neutral lines already in `shared/brochure.css`.
- Type: Georgia for headlines, Inter (already loaded by `shared/brochure.css`) for everything else. Sizes only from the scale in the CSS (`--t-xs` to `--t-3xl`). Spacing only from `--s1` to `--s5`.
- Style: flat. No shadows, no gradients, no 3D, no glow, no stock photos, no emoji. Every list item or card carries an icon (inline SVG, 1.6 stroke, as in `.icon` in the CSS). Images of the product are drawn as flat HTML/CSS illustrations of real screens, not photographs.
- Page: 210 x 297 mm, each page one `<section class="page">`. Link `../../shared/brochure.css`. Page numbers and the small logo go in `.folio`. Keep all text 8 mm inside the trim edge.

## Truthfulness rules (hard limits)

The product is in engineering acceptance, not certified, and no hospital has yet been formally accepted for production. Therefore:

1. Do not claim any certification, accreditation, regulatory approval, clinical validation, "HIPAA compliant", "ISO certified", "CE marked" or similar. You may say the product is **built toward** a named standard only if the repo documents that (read `docs/`), and say "built toward", never "compliant".
2. Do not invent customers, hospitals, testimonials, statistics, percentages, prices, awards, partner names, dates or phone numbers. The only hard numbers allowed are the ones you verify in `registers/canonical-modules.json` and `registers/canonical-screens.json` (40 modules, 261 screens) and facts you read in the code or docs (English and French, runs on the hospital's own servers, works through network outages with a secure local queue, role-based access, patient records separated by facility, audit trail). Cite the file you took each fact from in an HTML comment next to it.
3. Product screens shown in the brochure are illustrations built from real screens and use **synthetic** patient names. Put "Illustration with synthetic data" in small print wherever one appears.
4. The seal is decorative. Never write that it certifies or verifies anything.
5. Contact: website `medicuria.com` only. No email, phone or street address unless you find one already published in the repo's brand or README files.
6. Tone: plain, confident, short sentences, written for a hospital director. Name the problem, then the answer. No hype words ("revolutionary", "cutting-edge", "AI-powered" unless the feature really exists).

## Page plan

| Pages | Owner | Content |
| --- | --- | --- |
| 1-2 | Agent A | Cover (logo, seal, tagline "Africa medical intelligence synchronized", one flat product illustration) and the case for Medicuria: the problems of paper and disconnected systems, what Medicuria is, who it is for, three headline facts. |
| 3-4 | Agent B | The clinical journey: registration, triage, consultation and records, nursing and medication, laboratory and imaging, theatre, blood bank, discharge. One flow diagram plus short module cards. |
| 5-6 | Agent C | Running the whole hospital: billing and insurance, pharmacy and stores, people and rostering, facilities, analytics. Then trust: access by role, separation of patient records by facility, audit trail, works offline, English and French, runs on your own servers. |
| 7-8 | Agent D | Getting started: the installation manager, signed offline installation package, rollout in stages, training and support approach, what a site must prepare. Back cover with seal, logo, `medicuria.com` and the "what you can run today" honesty box (read the root `README.md` "What can I run?" table and state it plainly in marketing language without hiding the production status). |

## Deliverables per agent

In `pages/<your-folder>/` (A: `p01-02`, B: `p03-04`, C: `p05-06`, D: `p07-08`):

- `index.en.html` and `index.fr.html`: two pages each, `<html lang="en">` or `lang="fr"`. The French is written for a French-speaking African hospital audience, not machine-translated word for word.
- `SOURCES.md`: each claim and the repo file it came from.
- Do not touch any file outside your folder. Do not edit `shared/`. If you need an extra style, put it in a `<style>` block in your own pages and reuse the tokens.
- Do not run builds, do not commit, do not push. You may open your HTML in a browser to check it. If you cannot view it, check by reasoning on the CSS and report that you could not look at it.

## Quality bar

- No text overflows its box, no clipped words, nothing closer than 8 mm to the trim edge, minimum body text 9 pt, minimum 4.5:1 contrast.
- EN and FR both fit the same layout (French runs about 20% longer; leave room).
- Report back: the files you wrote, the facts you used and their sources, anything you could not verify, and anything you want changed in `shared/`.
