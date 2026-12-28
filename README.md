# خەمڵێنەری کەرەستەی بیناسازی — Building Materials Estimator

A website that estimates concrete, rebar, blocks, gypsum, cost and schedule for a house, with a realistic 3D view.
Kurdish (Sorani), English and Arabic.

## Folders

| Path | What |
|---|---|
| `site/` | **The website.** This is the folder to publish. |
| `site/index.html` | Page markup. Text is tagged with `data-i18n` keys. |
| `site/css/style.css` | All styling (right-to-left and left-to-right). |
| `site/js/i18n.js` | Translations (ckb / en / ar) and `t()`. |
| `site/js/geometry.js` | Rooms → walls, slabs, structural grid, windows/doors, stair, land, parking. Pure, no page access. |
| `site/js/estimate.js` | Quantities and cost. **All engineering rules of thumb are here** (`RULES`, `WASTE`, `DIST`, `QUALITY`, kg/m³ per element), plus the split of the cost by building phase. Pure. |
| `site/js/drawing.js` | Printable floor plans (axes, dimensions, doors, stair) as SVG. Pure. |
| `site/js/app.js` | The page: inputs, plan editor, projects, undo, share link, results. |
| `site/js/viewer3d.js` | The 3D view (three.js, loaded from a CDN). |
| `site/sw.js`, `site/manifest.webmanifest`, `site/icons/` | Works offline after the first visit and can be installed as an app. |
| `tests/index.html` | Automated checks for `geometry.js` and `estimate.js`. |

## Run it

- Quick look: double-click `site/index.html` (needs internet for the 3D library).
  Offline mode and "install as app" only work when the site is served over http(s).
- Local server (from this folder): `python -m http.server 8731` then open <http://localhost:8731/site/>.

## Tests

Open `tests/index.html` in a browser (a double-clicked file works). The page title shows `PASS n/n` or `FAIL`.
Run it after every change to `geometry.js` or `estimate.js`.

## Publish

**GitHub Pages (live):** <https://lawand-eng.github.io/civil-calc/>
Every push to `main` republishes `site/` automatically (`.github/workflows/pages.yml`). Feedback from the site
arrives as GitHub issues labelled `feedback`.

**Netlify (alternative):** drag the **`site`** folder (not the whole project — it contains `.git`) onto the site's
**Deploys** page. There the feedback form uses Netlify Forms instead (turn on form detection).

When you change files the site caches, bump `CACHE` in `site/sw.js` (e.g. `civil-calc-v8`) so visitors get the new files.
If the site moves to another address, update `og:url` / `og:image` in `site/index.html`.

## Calibrating with real houses

When real quantities from a finished house are known, compare them with the site's numbers and adjust
the per-element kg/m³ values and `RULES` in `site/js/estimate.js`. Keep the test ranges in `tests/index.html` in step.
