// Catalog sources: Brickognize (photo search keyed to BrickLink IDs),
// Rebrickable (text search of the minifig catalog) and link builders for
// BrickLink, Brickset and Rebrickable pages.

const BRICKOGNIZE_URL = "https://api.brickognize.com/predict/figs/";
const REBRICKABLE_API = "https://rebrickable.com/api/v3/lego";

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

/** Search Rebrickable's minifig catalog by text. Needs a free Rebrickable API key. */
export async function rebrickableSearch(query, apiKey, { signal, pageSize = 6 } = {}) {
  const url = `${REBRICKABLE_API}/minifigs/?search=${encodeURIComponent(query)}&page_size=${pageSize}`;
  const res = await fetch(url, { headers: { Authorization: `key ${apiKey}` }, signal });
  if (res.status === 401 || res.status === 403) throw new Error("Rebrickable rejected the API key");
  if (!res.ok) throw new Error(`Rebrickable answered ${res.status}`);
  const data = await res.json();
  return (data.results || []).map((fig) => ({
    key: `rb:${fig.set_num}`,
    source: "Rebrickable",
    bricklinkId: null,
    rebrickableId: fig.set_num,
    name: fig.name,
    imageUrl: fig.set_img_url || null,
    score: null,
    category: fig.num_parts ? `${fig.num_parts} parts` : null,
    rebrickableUrl: fig.set_url || null,
  }));
}

/** Look up a BrickLink-numbered figure on Rebrickable (their search matches external IDs). */
export async function rebrickableByBricklinkId(blId, apiKey, { signal } = {}) {
  const hits = await rebrickableSearch(blId, apiKey, { signal, pageSize: 3 });
  return hits[0] || null;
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
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const w = Math.round(bitmap.width * scale);
  const h = Math.round(bitmap.height * scale);
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  canvas.getContext("2d").drawImage(bitmap, 0, 0, w, h);
  bitmap.close?.();
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.88));
  const dataUrl = canvas.toDataURL("image/jpeg", 0.88);
  return { blob, dataUrl, base64: dataUrl.split(",")[1], width: w, height: h };
}
