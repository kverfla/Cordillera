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

/** Links to the three catalog sites for one candidate. */
export function catalogLinks(c) {
  const q = encodeURIComponent(c.name || "");
  const links = [];
  if (c.bricklinkId) {
    const id = encodeURIComponent(c.bricklinkId);
    links.push({ label: "BrickLink", url: c.bricklinkUrl || `https://www.bricklink.com/v2/catalog/catalogitem.page?M=${id}` });
    links.push({ label: "Brickset", url: `https://brickset.com/minifigs/${id}` });
    links.push({
      label: "Rebrickable",
      url: c.rebrickableUrl || `https://rebrickable.com/search/?show_printed=on&search_type=minifig&q=${id}`,
    });
  } else {
    links.push({ label: "BrickLink", url: `https://www.bricklink.com/v2/search.page?q=${q}#T=M` });
    links.push({ label: "Brickset", url: `https://brickset.com/minifigs?query=${q}` });
    links.push({
      label: "Rebrickable",
      url: c.rebrickableUrl || `https://rebrickable.com/minifigs/${encodeURIComponent(c.rebrickableId || "")}/`,
    });
  }
  return links;
}

/** Shrink a photo to at most maxSide pixels and re-encode as JPEG. */
export async function preparePhoto(file, maxSide = 1280) {
  const img = await decodeImage(file);
  const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
  const w = Math.max(1, Math.round(img.width * scale));
  const h = Math.max(1, Math.round(img.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  canvas.getContext("2d").drawImage(img.source, 0, 0, w, h);
  img.release();
  const dataUrl = canvas.toDataURL("image/jpeg", 0.88);
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.88));
  return { blob: blob || dataUrlToBlob(dataUrl), dataUrl, base64: dataUrl.split(",")[1], width: w, height: h };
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
