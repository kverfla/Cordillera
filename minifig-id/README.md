# Minifig ID

A static web app that identifies a LEGO minifigure, or a single minifigure part
such as a torso, from a photo and links it to
BrickLink, Brickset and Rebrickable. There's no build step and no server: open
`index.html` from any static host (e.g. GitHub Pages).

## Installing it as an app

Minifig ID is an installable web app (PWA). One copy, hosted on any HTTPS static host,
installs on every platform without an app store:

| Device | How to install | Extras once installed |
|---|---|---|
| iPhone / iPad | Safari › Share › **Add to Home Screen** | Full-screen, camera picker |
| Android | Chrome › **Install** prompt (or ⋮ › Install app) | Shows up in the share sheet: share a photo from Gallery or Camera straight to Minifig ID |
| Mac | Safari › File › **Add to Dock**, or the install icon in Chrome/Edge | Own window and Dock icon; "Open with" for images (Chrome/Edge) |
| Windows | Edge or Chrome › install icon in the address bar | Start menu entry; right-click a photo › Open with › Minifig ID; shows in the Windows share sheet |

The page detects the device and shows the matching instructions, or an **Install**
button where the browser supports one. The "Install the app" panel lists every platform.
The installed app opens instantly and works offline for your saved figures (their
catalog pictures are cached). Identifying a new photo needs a connection.

It must be served over **HTTPS** (or `localhost`) for install and offline to work. With
GitHub Pages turned on for this repository, the app would be at
`https://<owner>.github.io/<repo>/minifig-id/`.

When you change any app file, bump `VERSION` in `sw.js` so installed copies pick up
the new files.

To list it in the Microsoft Store, Google Play or the App Store, feed the hosted URL to
[PWABuilder](https://www.pwabuilder.com). It wraps the same app into store packages,
which need developer accounts.

## How it identifies a figure

1. **Photo search (no key needed):** the photo is shrunk to 1280 px and sent to
   [Brickognize](https://brickognize.com), a free image recognizer indexed on the
   BrickLink catalog. It returns up to 30 look-alike figures with BrickLink IDs
   (e.g. `sw0001a`), ranked by how similar they look.
2. **Torso look-alikes:** when the figure stands upright, its torso (the band
   from about a third to three-fifths of the way down) is cropped and searched
   too. Figures whose torso looks like this one are added with a "Similar torso"
   flag.
3. **Claude visual check (optional, Claude API key):** Claude Opus 5.5 sees your photo
   next to each candidate's catalog picture. It ranks them as exact match,
   other version of the same character, or different, and explains the printed
   details that separate near-identical variants. It judges the 10 best
   look-alikes and the 4 best torso look-alikes.

Every result comes from image similarity, not from matching names. The best 5
show first, and
"Show more" lists the rest. Tap **This is it** on the right one to add it to **My
collection** (kept in this browser). Results already in your collection carry a
green "In your collection" flag, in photo results and name search alike.
Confidence is coloured green from 90%, orange from 75 to 89% and red below 75%.

**Larger pictures:** tap any result's picture, in photo results, name search or
My collection, to open it large. The picture grows out of the result into the
window while the page dims, and shrinks back into its result when closed. With
"reduce motion" switched on in the device's settings it just appears. The viewer uses the biggest picture it can
find. For a BrickLink figure it tries Brickset's large photo (only some figures
have one), then BrickLink's picture, then Brickognize's thumbnail. Catalog
figures use Rebrickable's 800 px photo, and parts show any extra angles
Brickognize has. Opened from a photo search, the viewer shows your photo side by
side with the result, at the same size. Your photo is cropped to the figure or
part Brickognize found in it, so it isn't lost in the background. Tap either
picture to see it on its own, bigger, and tap again to compare. Use the arrows,
arrow keys or a swipe to step through the results; your photo stays put.
The viewer has the result's own button. Opened from a photo search, **This is
it** picks that result, closes the viewer and highlights your pick. Opened from
name search, **Add to collection** adds it and the viewer stays open.

**Minifigure or part, worked out for you:** there's nothing to choose. Each photo,
or each marked box, first goes to Brickognize's general recognizer, which compares
it with minifigures and parts together. If the closest part looks more alike than
the closest minifigure, it's treated as that part, and BrickLink's category says
which kind: torso, legs, head, hair/headgear or accessory. Otherwise it's a whole
minifigure. The result says "Looks like a torso" (or whatever it found), with
"Not right? Search as:" buttons to search again as another kind. A marked box is
judged and part-searched exactly as drawn. The usual small margin around it would
take in bits of the head and legs around a torso still on a figure, and that
would look like a whole figure.

A part photo goes to Brickognize's parts recognizer (up to 50 look-alikes), and
results are limited to that kind of part. For a torso, the minifigures with a
similar-looking torso are listed under the matches. Part results link to the
BrickLink part page, BrickLink's list of minifigures with that part, and a
Rebrickable search. Claude gets a part-specific prompt. Picked parts go into My
collection, marked "Part". Detection is weakest on plain parts with little print,
such as plain legs. Use "Search as" for those.

**Several figures or parts in one photo:** the app boxes each one by itself
as soon as the photo loads, without a key and without sending the photo anywhere
(`detect.js` learns the background colour from the photo's edges and finds what
stands out from it). Remove a wrong box with ×, or tap "Mark more" to drag one
around something it missed. Works best when the figures stand apart on a plain
surface; figures that overlap may share one box. With a Claude key, "Find them
with Claude" looks more carefully. Each box is cropped from the full-resolution
photo and identified separately.

**Catalog links:** a figure with a BrickLink ID (from the photo search) links
straight to its BrickLink, Brickset and Rebrickable pages. Catalog figures have
only Rebrickable's long names, which BrickLink and Brickset searches don't match.
They link instead to the set the figure comes in: Brickset's "minifigs in set" page
and BrickLink's set inventory list that set's few figures, this one among them.

## My collection

The collection can be grouped by **Theme**, **Character**, **Type** (minifigures,
torsos, legs, heads, hair and headgear, accessories) or **Date added** (by month),
or listed **A–Z**. A filter box narrows it by name, theme, subtheme or id.
Groups can be collapsed, and the choice of grouping is remembered.

Groups are worked out from what each saved item already holds, so older and
synced items group the same way and nothing extra is stored:
- **Theme and subtheme:** from the catalog category, e.g. BrickLink's
  "Star Wars / Episode 1" or Rebrickable's "Star Wars › Episode IV-VI". Items with
  no category use their BrickLink id prefix (`sw` is Star Wars, `col` is
  Collectible Minifigures). Loose parts have their own group.
- **Character:** the name before the first comma, without brackets, so
  "Luke Skywalker, Hoth Outfit" and "Luke Skywalker (Hoth)" group together.
- **Year:** shown when the catalog has it (Rebrickable figures).

## Sign-in and sync

**Sign in** (top right) keeps the collection on every device: Google, or email
and password, through Firebase. It uses the same Firebase project and accounts as
the Dive log. Signed out, the collection stays on the device as before. See
[SYNC_SETUP.md](SYNC_SETUP.md): the updated database rules must be published in the
Firebase console before sync works.

## Name search

Choose Minifigures, or a kind of part (Torsos, Legs, Heads, Hair & headgear,
Accessories, All parts).

**Parts:** `data/parts.json` holds the 18,765 parts that appear in at least one
minifigure (torsos, legs, heads, headgear and accessories), with colours, a
picture and the figures each one comes in (741 KB gzipped, loaded only when you
search parts). Search by print, colour or part number ("bunny suit", "dark blue",
"3626c"). "Used in N minifigures" opens the figures with that part. Rebuild it
from `parts`, `part_categories`, `inventories`, `inventory_parts` and `colors`:

```sh
python3 tools/build-parts.py <that folder>
```

**Minifigures:** name search needs no key and works offline. It runs in the browser over
`data/catalog.json`, which holds all 17,421 minifigs from Rebrickable's free
data downloads, with their themes, years and sets (311 KB gzipped). Type a
character, theme, year or set number ("luke hoth", "series 7 bunny", "75192"),
or a BrickLink ID (`sw0001a`) to jump to that BrickLink entry.

To refresh the catalog, download `minifigs`, `sets`, `themes`, `inventories`
and `inventory_minifigs` (`.csv.gz`) from https://rebrickable.com/downloads/
into one folder. Then run:

```sh
python3 tools/build-catalog.py <that folder>
```

## Why not the BrickLink or Brickset APIs directly?

- BrickLink's API uses OAuth 1.0 with seller credentials and doesn't allow
  browser (CORS) calls. It would need a backend, and it has no image search anyway.
- Brickset's API needs a key and a user hash, and it is set-oriented. Its
  minifig pages use BrickLink-style IDs, so the app links to
  `brickset.com/minifigs/<BrickLink id>` directly.

## Keys

The optional Claude key is entered in **Settings** and kept in this browser's
localStorage only. It is sent directly to `api.anthropic.com` (the Claude SDK
runs with `dangerouslyAllowBrowser`). That suits a personal tool. Use a key
with a spending limit, and don't save keys on a shared computer. For a public
deployment, move the Claude call behind a small server.

## Files

- `index.html`: page and styles
- `app.js`: UI and the identification pipeline
- `sources.js`: Brickognize client (figures and parts), catalog link builders, photo resizing and cropping
- `viewer.js`: the large picture viewer, with its "This is it" button
- `detect.js`: finding several figures or parts in one photo, on the device
- `organize.js`: grouping the collection by theme, character, type or date
- `collection.js`: the user's collection (on the device, or in the account when signed in) and the "already identified" check
- `sync.js`, `firebase-config.js`, `vendor/firebase-13.4.0/`: sign-in and sync (Firebase compat SDK 13.4.0, same build as the Dive log)
- `catalog.js` + `data/catalog.json`: the bundled, keyless name search (`tools/build-catalog.py` builds the data)
- `parts.js` + `data/parts.json`: the bundled minifigure parts search (`tools/build-parts.py` builds the data)
- `install.js`: service worker registration, per-platform install prompts, shared/opened photos, offline notice
- `manifest.webmanifest`, `sw.js`, `icons/`, `screenshots/`: what makes it installable and work offline
- `claude.js`: the Claude call (structured JSON output, refusal fallback, retries without catalog images if Claude can't fetch them)
- `vendor/anthropic-sdk-1.21.0.mjs`: `@anthropic-ai/sdk` 1.21.0 bundled for the browser with esbuild

To rebuild the vendored SDK:

```sh
npm install @anthropic-ai/sdk esbuild
echo 'export { default } from "@anthropic-ai/sdk";' > entry.js
npx esbuild entry.js --bundle --format=esm --platform=browser --minify --outfile=anthropic-sdk-<version>.mjs
```

LEGO® is a trademark of the LEGO Group, which does not sponsor or endorse this app.
