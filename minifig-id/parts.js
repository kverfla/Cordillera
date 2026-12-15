// Bundled minifigure parts catalog (built from Rebrickable's free downloads by
// tools/build-parts.py): torsos, legs, heads, headgear and accessories, each with
// the figures it comes in. Loaded only when someone searches for parts.
import { loadCatalog, figByNumber, toCandidate as figCandidate } from "./catalog.js";

/** Part kinds, in the order the app shows them. "part" means any kind. */
export const PART_KINDS = {
  torso: { label: "Torso", plural: "torsos" },
  legs: { label: "Legs", plural: "legs" },
  head: { label: "Head", plural: "heads" },
  headgear: { label: "Hair & headgear", plural: "hair and headgear" },
  accessory: { label: "Accessory", plural: "accessories" },
};

let loading = null;

export function loadParts() {
  loading ??= fetch("data/parts.json")
    .then((r) => {
      if (!r.ok) throw new Error(`parts catalog download failed (${r.status})`);
      return r.json();
    })
    .then(index)
    .catch((err) => {
      loading = null;
      throw err;
    });
  return loading;
}

function index(data) {
  const parts = data.parts.map(([num, name, kindIdx, colorIdx, imgIdx, imgRest, figs, figCount]) => {
    const kind = data.kinds[kindIdx];
    const colors = colorIdx.map((i) => data.colors[i]);
    return {
      num, name, kind, colors, figs, figCount,
      image: imgRest ? data.images[imgIdx] + imgRest : null,
      nameText: normalize(name),
      otherText: normalize(`${colors.join(" ")} ${num}`),
    };
  });
  return { built: data.built, parts };
}

function normalize(s) {
  return ` ${String(s)
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()} `;
}

const STOP = new Set(["torso", "torsos", "legs", "leg", "head", "heads", "minifig", "minifigure", "part", "parts", "with", "and", "the", "print", "pattern"]);

/**
 * Search the parts catalog by words in the name, colour or part number.
 * `kind` limits it to one kind of part (torso, legs, head, headgear, accessory).
 * Words that only name the kind ("torso", "legs") are ignored, since the kind
 * filter already covers them. Returns { total, partial, results }.
 */
export async function searchParts(query, { kind = null, limit = 24 } = {}) {
  const cat = await loadParts();
  const all = normalize(query).trim().split(/\s+/).filter(Boolean);
  const words = all.filter((w) => !STOP.has(w));
  const pool = kind ? cat.parts.filter((p) => p.kind === kind) : cat.parts;
  if (!words.length) {
    // Just "torso" (or nothing) with a kind chosen: the most common parts of that kind.
    if (!kind && !all.length) return { total: 0, results: [] };
    const k = kind || kindFromWords(all);
    const list = k ? cat.parts.filter((p) => p.kind === k) : pool;
    return { total: list.length, partial: false, results: list.slice(0, limit).map(toCandidate) };
  }

  const scored = [];
  for (const p of pool) {
    let matched = 0;
    let score = 0;
    for (const w of words) {
      const s = wordScore(p, w);
      if (s) {
        matched++;
        score += s;
      }
    }
    if (matched) scored.push({ p, matched, score });
  }
  const best = Math.max(0, ...scored.map((s) => s.matched));
  const need = best === words.length ? words.length : Math.max(1, Math.ceil(words.length / 2));
  const hits = scored.filter((s) => s.matched >= need);
  hits.sort((a, b) => b.matched - a.matched || b.score - a.score || b.p.figCount - a.p.figCount || a.p.name.length - b.p.name.length);
  return { total: hits.length, partial: best < words.length, results: hits.slice(0, limit).map((h) => toCandidate(h.p)) };
}

function kindFromWords(words) {
  if (words.some((w) => w.startsWith("torso"))) return "torso";
  if (words.some((w) => w.startsWith("leg"))) return "legs";
  if (words.some((w) => w === "head" || w === "heads")) return "head";
  return null;
}

function wordScore(p, w) {
  if (p.num.toLowerCase() === w) return 6;
  if (p.nameText.includes(` ${w} `)) return 4;
  if (p.nameText.includes(` ${w}`)) return 3;
  if (w.length >= 4 && p.nameText.includes(w)) return 2;
  if (p.otherText.includes(` ${w}`)) return 1;
  return 0;
}

export function toCandidate(p) {
  return {
    key: `rbp:${p.num}`,
    kind: p.kind,
    source: "Rebrickable parts",
    bricklinkId: null,
    rebrickableId: p.num,
    name: p.name,
    imageUrl: p.image,
    score: null,
    category: [PART_KINDS[p.kind]?.label, p.colors[0]].filter(Boolean).join(" · "),
    figCount: p.figCount,
    figNums: p.figs,
    rebrickableUrl: `https://rebrickable.com/parts/${encodeURIComponent(p.num)}/`,
  };
}

/** The catalog figures a part comes in (up to the number listed in the data). */
export async function figuresWithPart(part) {
  const cat = await loadCatalog();
  return (part.figNums || []).map((n) => figByNumber(cat, n)).filter(Boolean).map(figCandidate);
}
