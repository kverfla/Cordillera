// Catalog sources: Brickognize (photo search keyed to BrickLink IDs), link
// builders for BrickLink, Brickset and Rebrickable pages, and photo resizing.
// Name search uses the bundled catalog in catalog.js.

const BRICKOGNIZE_URL = "https://api.brickognize.com/predict/figs/";

/**
 * Send a photo to Brickognize's minifigure recognizer.
 * Returns candidates in the app's common shape, best first.
 */
export async function brickognizeSearch(blob, { signal } = {}) {
  const form = new FormData();
  form.append("query_image", blob, "photo.jpg");
  const res = await fetch(BRICKOGNIZE_URL, { method: "POST", body: form, signal });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`Brickognize answered ${res.status}${text ? `: ${text.slice(0, 200)}` : ""}`);
  }
  const data = await res.json();
  const items = Array.isArray(data.items) ? data.items : [];
  return items.map((item) => {
    const sites = Array.isArray(item.external_sites) ? item.external_sites : [];
    const bl = sites.find((s) => /bricklink/i.test(s.name || s.url || ""));
    return {
      key: `bl:${item.id}`,
      source: "Brickognize",
      bricklinkId: item.id || null,
      rebrickableId: null,
      name: item.name || item.id || "Unknown figure",
      imageUrl: item.img_url || bricklinkImage(item.id),
      score: typeof item.score === "number" ? item.score : null,
      category: item.category || null,
      bricklinkUrl: bl?.url || null,
    };
  });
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
 * Crop one figure out of a prepared photo. `box` is {x0, y0, x1, y1} in the
 * 1280 px photo's pixels; a little margin is added around it.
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
  return encode(canvas);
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
