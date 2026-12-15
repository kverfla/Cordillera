// The user's collection of identified figures.
// Signed out: kept in this browser (localStorage). Signed in: kept in the
// account's Firestore collection (users/<uid>/minifigs), which works offline
// and syncs across devices (see sync.js).

const KEY = "minifig.saved"; // same key as the earlier "My figures" list
const listeners = new Set();

let items = readLocal();
let cloud = null; // { col } while signed in

function readLocal() {
  try {
    return JSON.parse(localStorage.getItem(KEY) || "[]");
  } catch {
    return [];
  }
}

function emit() {
  for (const fn of listeners) fn(items);
}

/** Figures in the active collection (cloud when signed in), newest first. */
export function list() {
  return items;
}

/** The figures saved on this device only (used to offer adding them to an account). */
export function localItems() {
  return readLocal();
}

export function isCloud() {
  return !!cloud;
}

const norm = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/** Is this candidate (or the same figure or part under another id) already in the collection? */
export function find(c, among = items) {
  const kind = c.kind || "fig";
  const bl = c.bricklinkId?.toLowerCase();
  const rb = c.rebrickableId?.toLowerCase();
  const name = norm(c.name);
  return (
    among.find(
      (s) =>
        s.key === c.key ||
        ((s.kind || "fig") === kind &&
          ((bl && s.bricklinkId?.toLowerCase() === bl) ||
            (rb && s.rebrickableId?.toLowerCase() === rb) ||
            (name && norm(s.name) === name))),
    ) || null
  );
}

export function has(c) {
  return !!find(c);
}

export function entryFor(c) {
  return {
    key: c.key,
    kind: c.kind || "fig",
    name: c.name,
    imageUrl: c.imageUrl || null,
    source: c.source || null,
    bricklinkId: c.bricklinkId || null,
    rebrickableId: c.rebrickableId || null,
    bricklinkUrl: c.bricklinkUrl || null,
    rebrickableUrl: c.rebrickableUrl || null,
    category: c.category || null,
    sets: c.sets || null,
    savedAt: c.savedAt || new Date().toISOString(),
  };
}

const docId = (key) => String(key).replace(/\//g, "_");

export function add(c) {
  if (find(c)) return;
  const entry = entryFor(c);
  if (cloud) {
    // Firestore applies the write locally at once (and offline), then syncs;
    // the snapshot listener in useCloud() updates `items`.
    const { onError } = cloud;
    cloud.col.doc(docId(entry.key)).set(entry).catch((err) => {
      onError?.(err); // switches back to this device's collection…
      addLocal(entry); // …and keeps the figure there
    });
    return;
  }
  addLocal(entry);
}

function addLocal(entry) {
  const local = readLocal();
  if (find(entry, local)) return;
  items = [entry, ...local];
  localStorage.setItem(KEY, JSON.stringify(items));
  emit();
}

export function remove(c) {
  const hit = find(c);
  if (!hit) return;
  if (cloud) {
    cloud.col.doc(docId(hit.key)).delete().catch((err) => cloud?.onError?.(err));
    return;
  }
  items = readLocal().filter((s) => s.key !== hit.key);
  localStorage.setItem(KEY, JSON.stringify(items));
  emit();
}

/** Add several entries to the account in one go (the "add this device's figures" offer). */
export async function addAllToCloud(entries) {
  if (!cloud) return 0;
  const fresh = entries.filter((e) => !find(e));
  for (let i = 0; i < fresh.length; i += 400) {
    const batch = cloud.db.batch();
    fresh.slice(i, i + 400).forEach((e) => batch.set(cloud.col.doc(docId(e.key)), entryFor(e)));
    await batch.commit();
  }
  return fresh.length;
}

/** Delete every figure in the account's synced collection. */
export async function clearCloud() {
  if (!cloud) return;
  const snap = await cloud.col.get();
  for (let i = 0; i < snap.docs.length; i += 400) {
    const batch = cloud.db.batch();
    snap.docs.slice(i, i + 400).forEach((d) => batch.delete(d.ref));
    await batch.commit();
  }
}

/**
 * Switch to the signed-in account's collection. `onSnapshotInfo` gets
 * {pending, fromCache} on each update; `onError` gets Firestore errors.
 * Returns a function that stops listening.
 */
export function useCloud(db, col, { onSnapshotInfo, onError }) {
  cloud = { db, col, onError };
  const stop = col.onSnapshot(
    { includeMetadataChanges: true },
    (snap) => {
      items = snap.docs.map((d) => d.data()).sort((a, b) => String(b.savedAt).localeCompare(String(a.savedAt)));
      emit();
      onSnapshotInfo?.({ pending: snap.metadata.hasPendingWrites, fromCache: snap.metadata.fromCache });
    },
    (err) => onError?.(err),
  );
  return stop;
}

/** Back to the collection saved on this device. */
export function useLocal() {
  cloud = null;
  items = readLocal();
  emit();
}

export function onChange(fn) {
  listeners.add(fn);
}

// Keep several open windows/tabs in step while signed out.
addEventListener("storage", (e) => {
  if (e.key === KEY && !cloud) {
    items = readLocal();
    emit();
  }
});
