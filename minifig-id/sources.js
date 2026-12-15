// Catalog sources: Brickognize (photo search keyed to BrickLink IDs), link
// builders for BrickLink, Brickset and Rebrickable pages, and photo resizing.
// Name search uses the bundled catalog in catalog.js.

const BRICKOGNIZE = "https://api.brickognize.com/predict";

/**
 * Brickognize's photo search. It ranks catalog items by how much they look like
 * the photo, so every candidate it returns is a look-alike, best first.
 * `what` is "figs" (whole minifigures), "parts", or "" for both together.
 * Returns { items, box }, where
 * box is the object Brickognize found, in the image's pixels.
 */
export async function brickognizeSearch(blob, { what = "figs", topK = 30, minScore = 0.2, signal } = {}) {
  const form = new FormData();
  form.append("query_image", blob, "photo.jpg");
  // what: "figs", "parts", or "" for the general recognizer (figures, parts and sets together)
  const url = `${BRICKOGNIZE}/${what ? `${what}/` : ""}?top_k_items=${topK}&min_similarity_items=${minScore}`;
  const res = await fetch(url, { method: "POST", body: form, signal });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`Brickognize answered ${res.status}${text ? `: ${text.slice(0, 200)}` : ""}`);
  }
  const data = await res.json();
  const items = (Array.isArray(data.items) ? data.items : []).map((item) => {
    const sites = Array.isArray(item.external_sites) ? item.external_sites : [];
    const bl = sites.find((s) => /bricklink/i.test(s.name || s.url || ""));
    const isPart = item.type === "part" || what === "parts";
    return {
      key: isPart ? `bl:P:${item.id}` : `bl:${item.id}`, // figure keys unchanged, so saved figures still match
      kind: isPart ? partKind(item.category) : item.type === "set" ? "set" : "fig",
      source: "Brickognize",
      bricklinkId: item.id || null,
      rebrickableId: null,
      name: item.name || item.id || (isPart ? "Unknown part" : "Unknown figure"),
      imageUrl: item.img_url || (isPart ? null : bricklinkImage(item.id)),
      score: typeof item.score === "number" ? item.score : null,
      category: item.category || null,
      bricklinkUrl: bl?.url || null,
    };
  });
  const b = data.bounding_box;
  const box = b && [b.left, b.upper, b.right, b.lower].every(Number.isFinite)
    ? { x0: b.left, y0: b.upper, x1: b.right, y1: b.lower, width: b.image_width, height: b.image_height }
    : null;
  return { items, box };
}

/**
 * Pictures for the large view of a figure or part.
 * - `sources`: other pictures of the same view, tried together; the largest
 *   one that loads wins. For a BrickLink figure: Brickset's large picture
 *   (only some figures have one), BrickLink's own, then the result's picture.
 * - `views`: different views of a part (Brickognize keeps a few angles).
 */
export function largerImages(c) {
  const own = c.imageUrl ? [c.imageUrl] : [];
  if (c.bricklinkId && (c.kind || "fig") === "fig") {
    const id = encodeURIComponent(c.bricklinkId);
    return { sources: [`https://images.brickset.com/minifigs/large/${id}.jpg`, bricklinkImage(c.bricklinkId), ...own], views: [] };
  }
  const m = c.imageUrl?.match(/^(https:\/\/storage\.googleapis\.com\/brickognize-static\/.+\/)0\.webp$/);
  if (m) return { sources: own, views: [0, 1, 2, 3].map((n) => `${m[1]}${n}.webp`) };
  return { sources: own, views: [] };
}

/** BrickLink's part category -> the app's part kind ("part" for anything else). */
export function partKind(category = "") {
  const c = String(category);
  if (/Torso/i.test(c)) return "torso";
  if (/Minifigure, (Legs|Hips)/i.test(c)) return "legs";
  if (/Headgear|Hair/i.test(c)) return "headgear";
  if (/Minifigure, Head/i.test(c)) return "head";
  if (/Minifigure|Utensil|Weapon/i.test(c)) return "accessory";
  return "part";
}

export function bricklinkImage(id) {
  return id ? `https://img.bricklink.com/ItemImage/MN/0/${encodeURIComponent(id)}.png` : null;
}

/**
 * The character part of a catalog name, which is what BrickLink and Brickset
 * search on: "Luke Skywalker, Hoth Outfit, Tan Hat" -> "Luke Skywalker",
 * "Kai (LEGO Ninjago Movie)" -> "Kai".
 */
export function shortName(name = "") {
  const first = String(name).split(",")[0].replace(/\s*\([^)]*\)\s*/g, " ").trim();
  return first || String(name).trim();
}

/**
 * Links to the three catalog sites for one candidate.
 * - A BrickLink id (from the photo search) opens that figure's page on each site.
 * - A catalog figure has no BrickLink id, and its long Rebrickable name finds
 *   nothing on BrickLink or Brickset. So we link to the set it comes in: Brickset's
 *   "minifigs in set" page and BrickLink's set inventory list just that set's few
 *   figures, with this one among them.
 * - With neither, search by the character name.
 */
export function catalogLinks(c) {
  if (c.kind && c.kind !== "fig") return partLinks(c);
  if (c.bricklinkId) {
    const id = encodeURIComponent(c.bricklinkId);
    return [
      { label: "BrickLink", url: c.bricklinkUrl || `https://www.bricklink.com/v2/catalog/catalogitem.page?M=${id}` },
      { label: "Brickset", url: `https://brickset.com/minifigs/${id}` },
      { label: "Rebrickable", url: c.rebrickableUrl || `https://rebrickable.com/search/?show_printed=on&search_type=minifig&q=${id}` },
    ];
  }
  const set = c.sets?.[0];
  const q = encodeURIComponent(shortName(c.name));
  const links = set
    ? [
        { label: "BrickLink", hint: `set ${set}`, url: `https://www.bricklink.com/v2/catalog/catalogitem.page?S=${encodeURIComponent(set)}#T=I` },
        { label: "Brickset", hint: `set ${set}`, url: `https://brickset.com/minifigs/in-${encodeURIComponent(set)}` },
      ]
    : [
        { label: "BrickLink", url: `https://www.bricklink.com/v2/search.page?q=${q}#T=M` },
        { label: "Brickset", url: `https://brickset.com/minifigs?query=${q}` },
      ];
  if (c.rebrickableId) {
    links.push({ label: "Rebrickable", url: c.rebrickableUrl || `https://rebrickable.com/minifigs/${encodeURIComponent(c.rebrickableId)}/` });
  } else {
    links.push({ label: "Rebrickable", url: `https://rebrickable.com/search/?show_printed=on&search_type=minifig&q=${q}` });
  }
  return links;
}

/** Links for a part: its catalog pages, and the minifigures it comes in. */
function partLinks(c) {
  if (c.bricklinkId) {
    const id = encodeURIComponent(c.bricklinkId);
    return [
      { label: "BrickLink", url: c.bricklinkUrl || `https://www.bricklink.com/v2/catalog/catalogitem.page?P=${id}` },
      { label: "Minifigures with it", hint: "BrickLink", url: `https://www.bricklink.com/catalogItemIn.page?P=${id}&in=M` },
      { label: "Rebrickable", url: `https://rebrickable.com/search/?show_printed=on&search_type=part&q=${encodeURIComponent(shortPartName(c.name))}` },
    ];
  }
  const q = encodeURIComponent(shortPartName(c.name));
  return [
    {
      label: "Rebrickable",
      url: c.rebrickableUrl ||
        (c.rebrickableId ? `https://rebrickable.com/parts/${encodeURIComponent(c.rebrickableId)}/` : `https://rebrickable.com/search/?show_printed=on&search_type=part&q=${q}`),
    },
    { label: "BrickLink", url: `https://www.bricklink.com/v2/search.page?q=${q}#T=P` },
  ];
}

/** "Torso, Bunny Suit with Pink Tummy / Tail Print, White Arms" -> "Torso Bunny Suit with Pink Tummy" */
function shortPartName(name = "") {
  return String(name).split(/\s+\/\s+|,\s*(?=[A-Z][a-z]+ (Arms|Hands)\b)/)[0].replace(/,/g, " ").replace(/\s+/g, " ").trim().slice(0, 60);
}

/**
 * Decode a photo once. Keeps a large copy for cropping single figures out of a
 * group photo, and a 1280 px JPEG of the whole photo for searching and display.
 */
export async function preparePhoto(file, maxSide = 1280) {
  const img = await decodeImage(file);
  const full = drawScaled(img.source, img.width, img.height, 2560);
  img.release();
  const photo = encode(drawScaled(full, full.width, full.height, maxSide));
  photo.full = full;
  return photo;
}

/**
 * Crop one figure (or part) out of a prepared photo or an earlier crop. `box`
 * is {x0, y0, x1, y1} in that image's pixels; a little margin is added around it.
 */
export function cropPhoto(photo, box, { margin = 0.08, maxSide = 1024 } = {}) {
  const k = photo.full.width / photo.width;
  const bw = box.x1 - box.x0;
  const bh = box.y1 - box.y0;
  const x0 = Math.max(0, (box.x0 - bw * margin) * k);
  const y0 = Math.max(0, (box.y0 - bh * margin) * k);
  const x1 = Math.min(photo.full.width, (box.x1 + bw * margin) * k);
  const y1 = Math.min(photo.full.height, (box.y1 + bh * margin) * k);
  const sw = Math.max(1, x1 - x0);
  const sh = Math.max(1, y1 - y0);
  const scale = Math.min(1, maxSide / Math.max(sw, sh));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(sw * scale));
  canvas.height = Math.max(1, Math.round(sh * scale));
  canvas.getContext("2d").drawImage(photo.full, x0, y0, sw, sh, 0, 0, canvas.width, canvas.height);
  const crop = encode(canvas);
  crop.full = canvas; // so a crop can be cropped again (a figure's torso)
  return crop;
}

function drawScaled(source, width, height, maxSide) {
  const scale = Math.min(1, maxSide / Math.max(width, height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  canvas.getContext("2d").drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas;
}

function encode(canvas) {
  const dataUrl = canvas.toDataURL("image/jpeg", 0.88);
  return {
    blob: dataUrlToBlob(dataUrl),
    dataUrl,
    base64: dataUrl.split(",")[1],
    width: canvas.width,
    height: canvas.height,
  };
}

// createImageBitmap is fastest, but some Safari versions reject some photo
// types (e.g. HEIC from the iPad/iPhone library); an <img> decodes anything
// the browser can display.
async function decodeImage(file) {
  if ("createImageBitmap" in window) {
    try {
      const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
      return { source: bmp, width: bmp.width, height: bmp.height, release: () => bmp.close?.() };
    } catch {
      /* fall back to <img> */
    }
  }
  const url = URL.createObjectURL(file);
  const el = new Image();
  el.decoding = "async";
  el.src = url;
  try {
    await el.decode();
  } catch {
    URL.revokeObjectURL(url);
    throw new Error("This photo format can't be read here. Try a JPEG or PNG.");
  }
  return { source: el, width: el.naturalWidth, height: el.naturalHeight, release: () => URL.revokeObjectURL(url) };
}

function dataUrlToBlob(dataUrl) {
  const bin = atob(dataUrl.split(",")[1]);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: "image/jpeg" });
}
