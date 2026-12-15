// Bundled minifig catalog (built from Rebrickable's free downloads by
// tools/build-catalog.py). Searchable with no API key, and offline once loaded.

let loading = null;

/** Load and index the catalog once. */
export function loadCatalog() {
  loading ??= fetch("data/catalog.json")
    .then((r) => {
      if (!r.ok) throw new Error(`catalog download failed (${r.status})`);
      return r.json();
    })
    .then(index)
    .catch((err) => {
      loading = null; // let a later search try again
      throw err;
    });
  return loading;
}

function index(data) {
  const figs = data.figs.map(([num, name, parts, y0, y1, themeIdx, sets]) => {
    const id = `fig-${String(num).padStart(6, "0")}`;
    const themes = themeIdx.map((i) => data.themes[i]);
    return {
      id, name, parts, y0, y1, themes, sets,
      nameText: normalize(name),
      otherText: normalize([themes.join(" "), y0 || "", y1 || "", sets.join(" "), id].join(" ")),
      setText: sets.map((s) => s.toLowerCase()),
    };
  });
  const byNum = new Map(data.figs.map((f, i) => [f[0], figs[i]]));
  return { built: data.built, figs, byNum };
}

/** A catalog figure by the number in its fig-NNNNNN id. */
export function figByNumber(cat, num) {
  return cat.byNum.get(num) || null;
}

function normalize(s) {
  return ` ${String(s)
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9-]+/g, " ")
    .trim()} `;
}

function tokens(query) {
  return normalize(query).trim().split(/\s+/).filter(Boolean);
}

/**
 * Search the catalog. Every word must match the figure's name, theme, year,
 * set number or id; if nothing matches all words, figures matching most of
 * them are returned. Returns { total, results } in the app's candidate shape.
 */
export async function searchCatalog(query, { limit = 24 } = {}) {
  const cat = await loadCatalog();
  const words = tokens(query);
  if (!words.length) return { total: 0, results: [] };

  const scored = [];
  for (const fig of cat.figs) {
    let matched = 0;
    let score = 0;
    for (const w of words) {
      const s = wordScore(fig, w);
      if (s) {
        matched++;
        score += s;
      }
    }
    if (matched) scored.push({ fig, matched, score });
  }

  const best = Math.max(0, ...scored.map((s) => s.matched));
  const need = best === words.length ? words.length : Math.max(1, Math.ceil(words.length / 2));
  const hits = scored.filter((s) => s.matched >= need);
  hits.sort(
    (a, b) =>
      b.matched - a.matched ||
      b.score - a.score ||
      b.fig.y1 - a.fig.y1 ||
      a.fig.name.length - b.fig.name.length,
  );
  return { total: hits.length, partial: best < words.length, results: hits.slice(0, limit).map((h) => toCandidate(h.fig)) };
}

function wordScore(fig, w) {
  if (fig.nameText.includes(` ${w} `)) return 4; // whole word in the name
  if (fig.nameText.includes(` ${w}`)) return 3; // start of a word in the name
  if (w.length >= 4 && fig.nameText.includes(w)) return 2; // inside a word
  if (/^\d{3,}/.test(w) && fig.setText.some((s) => s === w || s.startsWith(`${w}-`))) return 3; // set number
  if (fig.otherText.includes(` ${w}`)) return 1; // theme, year or id
  return 0;
}

export function toCandidate(fig) {
  const years = fig.y0 ? (fig.y0 === fig.y1 ? `${fig.y0}` : `${fig.y0}–${fig.y1}`) : null;
  return {
    key: `rb:${fig.id}`,
    source: "Rebrickable catalog",
    bricklinkId: null,
    rebrickableId: fig.id,
    name: fig.name,
    imageUrl: `https://cdn.rebrickable.com/media/sets/${fig.id}.jpg`,
    score: null,
    category: [fig.themes[0], years].filter(Boolean).join(" · ") || null,
    sets: fig.sets,
    rebrickableUrl: `https://rebrickable.com/minifigs/${fig.id}/`,
  };
}
