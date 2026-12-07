# Spatia

Measure a room, furnish it in 3D to true scale, see what it costs. An
installable web app (PWA) for homeowners and developers — no account, no
server-side storage, works offline once loaded.

> **Spatia** is a placeholder name.

Live: <https://spatia.pegbasket.workers.dev>

## Run it

```bash
node server.mjs
```

Deploy (Cloudflare Worker + static assets; wrangler is borrowed from a sibling project):

```bash
node ../handchords/node_modules/wrangler/bin/wrangler.js deploy
```

Bump `CACHE` in `sw.js` when the file list in `SHELL` changes.

Open <http://localhost:5174/>. No install step, no build step: plain ES
modules, with three.js vendored in `vendor/`.

Tests (44, dependency-free):

```bash
node test/run.mjs
```

## What it does

| Step | Screen | What happens |
|---|---|---|
| 1 | **Measure** | Type the room's size (rectangle or L-shape, doors, windows) — or read sizes off a photo / video frame. Live dimensioned plan. |
| 2 | **Design** | Add furniture from the catalog, drag it around in 2D or 3D, rotate, recolour, pick floor and wall finishes. Overlaps and pieces through walls are flagged. |
| 3 | **Budget** | Bill of materials per room, flooring and paint by measured area, currency conversion, CSV export, and a print pack with plans at an exact drafting scale (1:20 … 1:200). |

Everything is stored as integer millimetres. The 2D plan's viewBox is in mm
and the 3D scene is in metres, so both are to scale by construction.

## Measuring from a photo or video

Single-image metric rectification (`src/core/rectify.js`), not photogrammetry:

1. Tap the four corners of a wall, or any rectangle on it.
2. Tap both ends of something of known size and enter its length.
3. Tap any two points on that wall for a real distance.

A video is handled by pausing on a frame. Everything measured must lie on the
marked wall's plane.

### The trap this code is built to avoid

Four corners alone do **not** fix a rectangle's proportions — camera focal
length does. Focal length comes from the photo's EXIF, or is recovered from
perspective when the shot is oblique. When neither is available (a square-on
shot, a video frame), `rectify()` **returns an error instead of a number**, and
the screen asks for a second known length running the other way. There is a
test asserting this refusal; do not "fix" it with a fallback guess.

Checked end to end against a synthetic 4000 × 2700 mm wall: read back as
3.96 × 2.71 m with on-screen taps. **Not yet checked against a real photo of a
real object** — do that before trusting it for an order.

## Furniture and prices

- `src/data/catalog.js` is a starter catalog of generic pieces at typical
  sizes. Its prices are **rough USD estimates**, flagged "est." everywhere,
  until the user types in the price they were quoted.
- **Add a piece from a store**: paste a product link and the app reads the
  schema.org product data that page publishes (name, price, photo, sometimes
  size) through `/api/product` (`api/product.js`). Verified against a live
  IKEA product page. Stores may refuse automated requests; the form then takes
  the details by hand. A size is only accepted when the page states its unit.
- There is **no live feed of any store's catalog.** No major furniture retailer
  offers a free public product API; "Find it" links open each store's own
  search for the piece.
- Exchange rates are user-set starting points, never fetched.

## Layout

```
index.html, app.css       App shell
manifest.webmanifest, sw.js, icon*   PWA (network-first, offline fallback)
server.mjs                Local server: static files + /api/product
worker.js, wrangler.toml  Same thing as a Cloudflare Worker (`wrangler deploy`)
api/product.js            Store-page reader, shared by both servers
vendor/                   three.js r170 + OrbitControls
src/core/                 Pure functions, no DOM. The part that must be right.
  rectify, homography, intrinsics, exif, matrix   photo -> millimetres
  room, polygon, layout                           outlines, walls, openings, collisions
  cost, units                                     bill of materials, currency, mm <-> imperial
src/data/catalog.js       Catalog, finishes, store search links
src/app/                  UI: store, roomView, measure, plan (SVG), designView,
                          view3d + furniture3d (three.js), budgetView
test/                     tiny-test runner, synthetic camera, 44 cases
```

## Known limits

- Rooms are designed one at a time; they are not joined into a single house model.
- Furniture is drawn as simple solids at the true width × depth × height, not
  the product's actual 3D model.
- Photo taps have no zoom loupe; accuracy depends on how precisely corners are tapped.
- Projects live in this device's browser storage only. Photos are not saved.
- No live AR measuring (WebXR) yet; video means "pause on a frame".
