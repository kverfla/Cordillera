# Minifig ID

A static web app that identifies a LEGO minifigure from a photo and links it to
BrickLink, Brickset and Rebrickable. There's no build step and no server: open
`index.html` from any static host (e.g. GitHub Pages).

## How it identifies a figure

1. **Photo search (no key needed):** the photo is shrunk to 1280 px and sent to
   [Brickognize](https://brickognize.com), a free image recognizer indexed on the
   BrickLink catalog. It returns look-alike figures with BrickLink IDs
   (e.g. `sw0001a`) and similarity scores.
2. **Claude visual check (optional, Claude API key):** Claude Opus 5.5 sees your photo
   next to each candidate's catalog picture. It ranks them as exact match,
   other version of the same character, or different, and explains the printed
   details that separate near-identical variants. It also suggests catalog search
   terms.
3. **Rebrickable catalog search (optional, Rebrickable key):** if Claude isn't
   at least 75% sure of any candidate, Claude's search terms run against
   Rebrickable's minifig catalog. New candidates go back to Claude for a second
   ranking.

Every result links to BrickLink, Brickset and Rebrickable. A figure with a
BrickLink ID gets direct catalog pages; one without gets a name search. You can
save figures to a "My figures" list, kept in the browser's localStorage.

## Why not the BrickLink or Brickset APIs directly?

- BrickLink's API uses OAuth 1.0 with seller credentials and doesn't allow
  browser (CORS) calls. It would need a backend, and it has no image search anyway.
- Brickset's API needs a key and a user hash, and it is set-oriented. Its
  minifig pages use BrickLink-style IDs, so the app links to
  `brickset.com/minifigs/<BrickLink id>` directly.

## Keys

Keys are entered in **Settings** and kept in this browser's localStorage only.
They are sent directly to `api.anthropic.com` and `rebrickable.com` (the Claude
SDK runs with `dangerouslyAllowBrowser`). That suits a personal tool. Use a key
with a spending limit, and don't save keys on a shared computer. For a public
deployment, move the Claude call behind a small server.

## Files

- `index.html`: page and styles
- `app.js`: UI and the identification pipeline
- `sources.js`: Brickognize and Rebrickable clients, catalog link builders, photo resizing
- `claude.js`: the Claude call (structured JSON output, refusal fallback, retries without catalog images if Claude can't fetch them)
- `vendor/anthropic-sdk-1.21.0.mjs`: `@anthropic-ai/sdk` 1.21.0 bundled for the browser with esbuild

To rebuild the vendored SDK:

```sh
npm install @anthropic-ai/sdk esbuild
echo 'export { default } from "@anthropic-ai/sdk";' > entry.js
npx esbuild entry.js --bundle --format=esm --platform=browser --minify --outfile=anthropic-sdk-<version>.mjs
```

LEGO® is a trademark of the LEGO Group, which does not sponsor or endorse this app.
