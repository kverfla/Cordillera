// The user's collection of identified figures, kept in this browser.
// (Same storage key as the earlier "My figures" list, so nothing is lost.)

const KEY = "minifig.saved";
const listeners = new Set();

export function list() {
  try {
    return JSON.parse(localStorage.getItem(KEY) || "[]");
  } catch {
    return [];
  }
}

function write(items) {
  localStorage.setItem(KEY, JSON.stringify(items));
  for (const fn of listeners) fn(items);
}

const norm = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/** Is this candidate (or the same figure under another id) already in the collection? */
export function find(c, items = list()) {
  const bl = c.bricklinkId?.toLowerCase();
  const rb = c.rebrickableId?.toLowerCase();
  const name = norm(c.name);
  return (
    items.find(
      (s) =>
        s.key === c.key ||
        (bl && s.bricklinkId?.toLowerCase() === bl) ||
        (rb && s.rebrickableId?.toLowerCase() === rb) ||
        (name && norm(s.name) === name),
    ) || null
  );
}

export function has(c) {
  return !!find(c);
}

export function add(c) {
  const items = list();
  if (find(c, items)) return;
  items.unshift({
    key: c.key,
    name: c.name,
    imageUrl: c.imageUrl || null,
    source: c.source,
    bricklinkId: c.bricklinkId || null,
    rebrickableId: c.rebrickableId || null,
    bricklinkUrl: c.bricklinkUrl || null,
    rebrickableUrl: c.rebrickableUrl || null,
    category: c.category || null,
    sets: c.sets || null,
    savedAt: new Date().toISOString(),
  });
  write(items);
}

export function remove(c) {
  const hit = find(c);
  if (hit) write(list().filter((s) => s.key !== hit.key));
}

export function onChange(fn) {
  listeners.add(fn);
}

// Keep several open windows/tabs in step.
addEventListener("storage", (e) => {
  if (e.key === KEY) for (const fn of listeners) fn(list());
});
