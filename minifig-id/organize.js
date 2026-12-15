// Sorting the collection into groups: theme, character, type of item, or when
// it was added. Everything is worked out from what each saved entry already
// holds (its name, catalog category, ids and date), so older entries and synced
// ones group the same way and nothing new needs storing.
import { shortName } from "./sources.js";
import { PART_KINDS } from "./parts.js";

export const GROUPINGS = {
  theme: "Theme",
  character: "Character",
  type: "Type",
  added: "Date added",
  none: "A–Z",
};

const TYPE_ORDER = ["fig", "torso", "legs", "head", "headgear", "accessory", "part"];
const TYPE_LABELS = { fig: "Minifigures", ...Object.fromEntries(Object.entries(PART_KINDS).map(([k, v]) => [k, cap(v.plural)])), part: "Other parts" };
const NO_THEME = "Theme unknown";
const PARTS = "Loose parts";

// BrickLink minifigure id prefixes, for figures saved without a catalog category.
const PREFIX_THEMES = {
  sw: "Star Wars", hp: "Harry Potter", col: "Collectible Minifigures", njo: "NINJAGO", cty: "City",
  twn: "Town", sh: "Super Heroes", tlm: "The LEGO Movie", tlm2: "The LEGO Movie 2", frnd: "Friends",
  poc: "Pirates of the Caribbean", pi: "Pirates", cas: "Castle", sp: "Space", trn: "Train", hol: "Holiday & Event",
  idea: "LEGO Ideas", dis: "Disney", lor: "The Lord of the Rings", hob: "The Hobbit", sim: "The Simpsons",
  jw: "Jurassic World", min: "Minecraft", ow: "Overwatch", tnt: "Teenage Mutant Ninja Turtles", agt: "Agents",
  adv: "Adventurers", dim: "Dimensions", nex: "Nexo Knights", chi: "Legends of Chima",
  mk: "Monkie Kid", hs: "Hidden Side", vid: "VIDIYO", bat: "Batman", spd: "Spider-Man", avt: "Avatar",
  lea: "Elves", elf: "Elves", fst: "Fantasy Era", gen: "Generic", tts: "Toy Story", dp: "Disney Princess",
  mof: "Monster Fighters", pha: "Pharaoh's Quest", pm: "Power Miners", alp: "Alpha Team", aqu: "Aquazone",
  wst: "Western", rck: "Rock Raiders", ww: "Wild West", soc: "Sports", gal: "Galaxy Squad", ac: "Alien Conquest",
};

function cap(s) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** What a saved entry is, in the terms the groupings use. */
export function describe(e) {
  const kind = e.kind || "fig";
  const isFig = kind === "fig";
  let theme = null;
  let subtheme = null;
  let year = null;
  const cat = String(e.category || "").replace(/\s+/g, " ").trim();

  if (isFig && cat) {
    if (e.source === "Rebrickable catalog") {
      // "Star Wars › Episode IV-VI · 2020–2021"
      const [path, years] = cat.split(" · ");
      const parts = path.split(" › ");
      theme = parts[0] || null;
      subtheme = parts.slice(1).join(" › ") || null;
      year = years ? Number(years.match(/\d{4}/)?.[0]) || null : null;
    } else {
      // BrickLink: "Collectible Minifigures / Series 7 Minifigures"
      const parts = cat.split(" / ");
      theme = parts[0] || null;
      subtheme = parts.slice(1).join(" / ") || null;
    }
  }
  if (isFig && !theme && e.bricklinkId) {
    const prefix = String(e.bricklinkId).toLowerCase().match(/^[a-z]+/)?.[0];
    theme = PREFIX_THEMES[prefix] || null;
  }

  return {
    kind,
    isFig,
    theme: isFig ? theme || NO_THEME : PARTS,
    subtheme,
    year,
    character: isFig ? characterOf(e.name) : TYPE_LABELS[kind] || TYPE_LABELS.part,
    type: TYPE_LABELS[kind] || TYPE_LABELS.part,
    typeRank: TYPE_ORDER.indexOf(kind) < 0 ? TYPE_ORDER.length : TYPE_ORDER.indexOf(kind),
    added: e.savedAt ? new Date(e.savedAt) : null,
  };
}

/** "Luke Skywalker, Hoth Outfit" -> "Luke Skywalker"; "Bunny Suit Guy, Series 7 (…)" -> "Bunny Suit Guy". */
function characterOf(name) {
  const s = shortName(name).replace(/^minifig(ure)?\s+/i, "").replace(/\s+/g, " ").trim();
  return s ? cap(s) : "Unnamed";
}

const byName = (a, b) => a.e.name.localeCompare(b.e.name, undefined, { sensitivity: "base" });

/**
 * Split entries into ordered groups: [{ key, title, note, items: [entry…] }].
 * `filter` keeps only entries whose name, theme, character, id or category
 * contain every word.
 */
export function organize(entries, by = "theme", filter = "") {
  const words = filter.toLowerCase().split(/\s+/).filter(Boolean);
  const rows = entries
    .map((e) => ({ e, d: describe(e) }))
    .filter(({ e, d }) => {
      if (!words.length) return true;
      const text = [e.name, d.theme, d.subtheme, d.character, d.type, e.bricklinkId, e.rebrickableId, e.category, d.year]
        .filter(Boolean).join(" ").toLowerCase();
      return words.every((w) => text.includes(w));
    });

  if (by === "none") {
    return [{ key: "all", title: null, items: rows.sort(byName).map((r) => r.e) }];
  }

  const groups = new Map();
  for (const r of rows) {
    const { key, title, rank } = groupOf(r.d, by);
    if (!groups.has(key)) groups.set(key, { key, title, rank, rows: [] });
    groups.get(key).rows.push(r);
  }

  const list = [...groups.values()];
  if (by === "added") list.sort((a, b) => b.rank - a.rank);
  else if (by === "type") list.sort((a, b) => a.rank - b.rank);
  else list.sort((a, b) => a.rank - b.rank || a.title.localeCompare(b.title, undefined, { sensitivity: "base" }));

  return list.map((g) => {
    let rs = g.rows;
    if (by === "added") rs = rs.sort((a, b) => (b.d.added || 0) - (a.d.added || 0));
    else if (by === "theme") rs = rs.sort((a, b) => (a.d.subtheme || "").localeCompare(b.d.subtheme || "") || a.d.character.localeCompare(b.d.character) || byName(a, b));
    else if (by === "character") rs = rs.sort((a, b) => a.d.theme.localeCompare(b.d.theme) || byName(a, b));
    else rs = rs.sort(byName);
    return { key: g.key, title: g.title, note: noteFor(g, by), items: rs.map((r) => r.e) };
  });
}

function groupOf(d, by) {
  if (by === "character") {
    // Parts have no character: they gather at the end under their type.
    return d.isFig ? { key: `c:${d.character.toLowerCase()}`, title: d.character, rank: 0 } : { key: "c:parts", title: PARTS, rank: 1 };
  }
  if (by === "type") return { key: `t:${d.kind}`, title: d.type, rank: d.typeRank };
  if (by === "added") {
    if (!d.added || Number.isNaN(+d.added)) return { key: "a:unknown", title: "Date unknown", rank: -Infinity };
    const y = d.added.getFullYear();
    const m = d.added.getMonth();
    return { key: `a:${y}-${m}`, title: d.added.toLocaleDateString(undefined, { month: "long", year: "numeric" }), rank: y * 12 + m };
  }
  // theme
  const rank = d.theme === NO_THEME || d.theme === PARTS ? (d.theme === PARTS ? 2 : 1) : 0;
  return { key: `th:${d.theme.toLowerCase()}`, title: d.theme, rank };
}

/** A short line under a group's title: e.g. the characters or themes it spans. */
function noteFor(g, by) {
  const uniq = (xs) => [...new Set(xs.filter(Boolean))];
  if (by === "theme") {
    const subs = uniq(g.rows.map((r) => r.d.subtheme));
    return subs.length ? subs.slice(0, 4).join(" · ") + (subs.length > 4 ? ` · +${subs.length - 4} more` : "") : null;
  }
  if (by === "character") {
    const themes = uniq(g.rows.map((r) => (r.d.isFig ? r.d.theme : null)).filter((t) => t !== NO_THEME));
    return themes.length ? themes.slice(0, 3).join(" · ") : null;
  }
  return null;
}
