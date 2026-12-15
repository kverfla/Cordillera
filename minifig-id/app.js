import { brickognizeSearch, catalogLinks, preparePhoto, cropPhoto, bricklinkImage } from "./sources.js";
import { searchCatalog, loadCatalog } from "./catalog.js";
import { searchParts, loadParts, figuresWithPart, PART_KINDS } from "./parts.js";
import { analyzeWithClaude, detectFigures, describeClaudeError } from "./claude.js";
import * as collection from "./collection.js";
import * as viewer from "./viewer.js";
import { organize, describe } from "./organize.js";
import { findObjects } from "./detect.js";

const $ = (sel) => document.querySelector(sel);
const KEYS = { claude: "minifig.claudeKey", nameKind: "minifig.nameKind" };
const SHOW_FIRST = 5; // candidates shown per figure before "Show more"
const MIN_BOX = 0.03; // smallest box, as a share of the photo's width/height

let photo = null;
// What a photo shows is worked out for each figure or part: "fig" (a whole
// minifigure), a part kind (torso, legs, head, headgear, accessory) or "part"
// (another part). The person can correct it on the results.
let nameKind = localStorage.getItem(KEYS.nameKind) || "fig";
localStorage.removeItem("minifig.photoKind"); // the photo no longer asks what it shows
const isFigKind = (k) => k === "fig";
const kindLabel = (k) => PART_KINDS[k]?.label.toLowerCase() || "part";
/** "a whole minifigure", "a torso", "hair or headgear"… */
const kindPhrase = (k) =>
  isFigKind(k) ? "a whole minifigure" : k === "legs" ? "legs" : k === "headgear" ? "hair or headgear" : k === "part" ? "a minifigure part" : `a ${kindLabel(k)}`;
const KIND_CHOICES = [["fig", "Minifigure"], ["torso", "Torso"], ["legs", "Legs"], ["head", "Head"], ["headgear", "Hair & headgear"], ["accessory", "Accessory"], ["part", "Other part"]];
let boxes = []; // figures marked on the photo, in photo pixels
let drawMode = false;
let running = null;
const rerenders = new Map(); // result lists to redraw when the collection changes
localStorage.removeItem("minifig.rebrickableKey"); // no longer used: name search is built in

// ---------- settings ----------
const claudeKeyInput = $("#claudeKey");
claudeKeyInput.value = localStorage.getItem(KEYS.claude) || "";
$("#settingsForm").addEventListener("submit", (e) => {
  e.preventDefault();
  const value = claudeKeyInput.value.trim();
  if (value) localStorage.setItem(KEYS.claude, value);
  else localStorage.removeItem(KEYS.claude);
  $("#settingsSaved").textContent = "Saved on this device.";
  updateModeNote();
  updateTools();
  setTimeout(() => ($("#settingsSaved").textContent = ""), 2500);
});
const claudeKey = () => localStorage.getItem(KEYS.claude) || "";

function updateModeNote() {
  const parts = ["Photo search: Brickognize (BrickLink minifigures and parts)"];
  parts.push(claudeKey() ? "Claude visual check: on" : "Claude visual check: off (add a key in Settings)");
  $("#modeNote").textContent = parts.join(" · ");
}
updateModeNote();

// ---------- what to look for ----------
function chooser(root, get, set) {
  const sync = () => root.querySelectorAll("[data-kind]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.kind === get())));
  root.addEventListener("click", (e) => {
    const b = e.target.closest("[data-kind]");
    if (!b) return;
    set(b.dataset.kind);
    sync();
  });
  sync();
}

// ---------- photo input ----------
const drop = $("#drop");
for (const input of document.querySelectorAll("input[type=file].photo-input")) {
  input.addEventListener("change", () => {
    if (input.files[0]) loadPhoto(input.files[0]);
    input.value = ""; // choosing the same file again still fires
  });
}
drop.addEventListener("dragover", (e) => {
  e.preventDefault();
  drop.classList.add("over");
});
drop.addEventListener("dragleave", () => drop.classList.remove("over"));
for (const target of [drop, $("#editor")]) {
  target.addEventListener("dragover", (e) => e.preventDefault());
  target.addEventListener("drop", (e) => {
    e.preventDefault();
    drop.classList.remove("over");
    const file = [...e.dataTransfer.files].find((f) => f.type.startsWith("image/"));
    if (file) loadPhoto(file);
  });
}
document.addEventListener("paste", (e) => {
  const item = [...(e.clipboardData?.items || [])].find((i) => i.type.startsWith("image/"));
  if (item) loadPhoto(item.getAsFile());
});

// Photos shared into the installed app, or opened with it (see install.js).
window.addEventListener("minifig:photo", async (e) => {
  await loadPhoto(e.detail);
  if (photo) $("#identify").click();
});

async function loadPhoto(file) {
  try {
    photo = await preparePhoto(file);
  } catch (err) {
    showError(err?.message?.includes("format") ? err.message : "That file couldn't be read as an image.");
    return;
  }
  boxes = [];
  setDrawMode(false);
  $("#preview").src = photo.dataUrl;
  drop.hidden = true;
  $("#editor").hidden = false;
  $("#results").hidden = true;
  $("#error").hidden = true;
  $("#steps").hidden = true;
  renderBoxes();
  // Several figures or parts in the photo? Box them straight away.
  let found = [];
  try {
    found = findObjects(photo);
  } catch {
    found = [];
  }
  if (found.length) {
    boxes = found;
    renderBoxes(null, `Found ${found.length} figures or parts; each is identified separately. Remove a wrong box with ×, or tap “Mark more” to add one${claudeKey() ? ". “Find them with Claude” looks more carefully" : ""}.`);
  }
}

// ---------- marking figures on the photo ----------
const boxesEl = $("#boxes");

$("#drawMode").addEventListener("click", () => setDrawMode(!drawMode));
$("#clearBoxes").addEventListener("click", () => {
  boxes = [];
  renderBoxes();
});
$("#autoFind").addEventListener("click", async () => {
  if (!photo || !claudeKey()) return;
  const btn = $("#autoFind");
  btn.disabled = true;
  $("#boxHint").textContent = "Claude is looking for minifigures and loose parts in your photo…";
  try {
    const found = await detectFigures(claudeKey(), photo, { kind: "auto" });
    boxes = found.map(({ x0, y0, x1, y1 }) => ({ x0, y0, x1, y1 }));
    setDrawMode(false);
    renderBoxes(
      null,
      found.length
        ? `Claude found ${found.length} ${found.length === 1 ? "figure or part" : "figures and parts"}. Remove a wrong box with ×, or tap “Mark figures or parts” to add one.`
        : "Claude didn't find a minifigure or part. Mark it yourself, or identify the whole photo.",
    );
  } catch (err) {
    renderBoxes(null, describeClaudeError(err));
  } finally {
    btn.disabled = false;
  }
});

function setDrawMode(on) {
  drawMode = on;
  $("#stage").classList.toggle("drawing", on);
  $("#drawMode").setAttribute("aria-pressed", String(on));
  $("#drawMode").textContent = on ? "Done marking" : boxes.length ? "Mark more" : "Mark figures or parts";
  renderBoxes();
}

function updateTools() {
  $("#autoFind").hidden = !claudeKey();
  $("#autoFind").textContent = "Find them with Claude";
  $("#clearBoxes").hidden = !boxes.length;
  const n = boxes.length;
  $("#identify").textContent = n > 1 ? `Identify all ${n}` : "Identify";
  $("#identify").disabled = !photo;
}

function renderBoxes(temp = null, message = null) {
  boxesEl.innerHTML = "";
  if (!photo) return;
  const pct = (v, total) => `${((v / total) * 100).toFixed(3)}%`;
  const place = (b, node) => {
    node.style.left = pct(b.x0, photo.width);
    node.style.top = pct(b.y0, photo.height);
    node.style.width = pct(b.x1 - b.x0, photo.width);
    node.style.height = pct(b.y1 - b.y0, photo.height);
    return node;
  };
  boxes.forEach((b, i) => {
    const x = el("button", { type: "button", class: "box-x", "aria-label": `Remove box ${i + 1}` }, "×");
    // pointerdown for touch (a tap inside the drawing area doesn't always produce a
    // click), click for the keyboard. Re-rendering removes the button, so only one fires.
    const removeBox = (e) => {
      e.stopPropagation();
      e.preventDefault();
      boxes.splice(i, 1);
      renderBoxes();
    };
    x.addEventListener("pointerdown", removeBox);
    x.addEventListener("click", removeBox);
    boxesEl.append(place(b, el("div", { class: "box" }, el("span", { class: "box-n" }, String(i + 1)), x)));
  });
  if (temp) boxesEl.append(place(temp, el("div", { class: "box temp" })));
  $("#boxHint").textContent =
    message ??
    (drawMode
      ? "Drag a box around each minifigure or part. Tap × to remove a box."
      : boxes.length
        ? `${boxes.length} marked; each is identified separately.`
        : `Works for a whole minifigure or a single part such as a torso: the app tells which. Several in the photo? Spread them out a little so the app can box each one, or tap “Mark figures or parts” and drag a box around each one${claudeKey() ? ", or let Claude find them" : ""}.`);
  if (!drawMode) $("#drawMode").textContent = boxes.length ? "Mark more" : "Mark figures or parts";
  updateTools();
}

boxesEl.addEventListener("pointerdown", (e) => {
  if (!drawMode || !photo || e.target.closest(".box-x")) return;
  e.preventDefault();
  const rect = boxesEl.getBoundingClientRect();
  const at = (ev) => ({
    x: Math.max(0, Math.min(photo.width, ((ev.clientX - rect.left) / rect.width) * photo.width)),
    y: Math.max(0, Math.min(photo.height, ((ev.clientY - rect.top) / rect.height) * photo.height)),
  });
  const start = at(e);
  let box = { x0: start.x, y0: start.y, x1: start.x, y1: start.y };
  boxesEl.setPointerCapture?.(e.pointerId);
  const move = (ev) => {
    const p = at(ev);
    box = { x0: Math.min(start.x, p.x), y0: Math.min(start.y, p.y), x1: Math.max(start.x, p.x), y1: Math.max(start.y, p.y) };
    renderBoxes(box);
  };
  const up = () => {
    boxesEl.removeEventListener("pointermove", move);
    boxesEl.removeEventListener("pointerup", up);
    boxesEl.removeEventListener("pointercancel", up);
    if (box.x1 - box.x0 >= photo.width * MIN_BOX && box.y1 - box.y0 >= photo.height * MIN_BOX) {
      boxes.push(roundBox(box));
    }
    renderBoxes();
  };
  boxesEl.addEventListener("pointermove", move);
  boxesEl.addEventListener("pointerup", up);
  boxesEl.addEventListener("pointercancel", up);
});

const roundBox = (b) => ({ x0: Math.round(b.x0), y0: Math.round(b.y0), x1: Math.round(b.x1), y1: Math.round(b.y1) });

// ---------- identification ----------
$("#identify").addEventListener("click", async () => {
  try {
    await identify();
  } catch (err) {
    showError(`Something went wrong: ${err.message || err}`);
  } finally {
    $("#identify").disabled = !photo;
  }
});

async function identify() {
  if (!photo) return;
  running?.abort();
  const ctrl = new AbortController();
  running = ctrl;
  const { signal } = ctrl;
  setDrawMode(false);

  $("#identify").disabled = true;
  $("#error").hidden = true;
  $("#steps").hidden = true;
  const list = $("#matches");
  list.innerHTML = "";
  for (const k of [...rerenders.keys()]) if (k.startsWith("fig")) rerenders.delete(k);

  const regions = boxes.length ? boxes.map((box) => ({ box })) : [{ box: null }];
  const groups = regions.map((r, i) => {
    const g = figureGroup(i + 1, regions.length, r.box ? cropPhoto(photo, r.box) : photo, !!r.box);
    // Exactly the marked box, without the margin: the margin around a torso still on
    // a figure takes in bits of head and legs, which then look like a whole figure.
    g.tight = r.box ? cropPhoto(photo, r.box, { margin: 0 }) : null;
    list.append(g.root);
    return g;
  });
  $("#results").hidden = false;
  $("#resultsTitle").textContent = regions.length > 1 ? `2. Matches for ${regions.length} figures or parts` : "2. Matches";
  $("#results").scrollIntoView({ behavior: "smooth", block: "start" });

  for (const g of groups) {
    if (signal.aborted) return;
    g.signal = signal;
    await identifyFigure(g, signal);
  }
}

/** Search one figure or part again as the kind the person chose. */
async function researchAs(g, kind) {
  g.ctrl?.abort();
  const ctrl = new AbortController();
  g.ctrl = ctrl;
  g.signal?.addEventListener("abort", () => ctrl.abort()); // a new photo search stops this one too
  Object.assign(g, { kind, chosen: true, compare: null, picked: null, pickedAdded: false, expanded: false, figs: [], searchFailed: false, ranked: [], analysis: null });
  g.steps = new Steps(g.stepsRoot);
  g.body.innerHTML = "";
  await identifyFigure(g, ctrl.signal);
}

function figureGroup(n, total, image, cropped) {
  const noun = "Item";
  const steps = el("ol", { class: "steps", "aria-live": "polite" });
  const body = el("div", { class: "group-body" });
  const root = el("section", { class: "figure-group", "aria-label": `${noun} ${n}` },
    el("div", { class: "group-head" },
      cropped || total > 1 ? el("img", { src: image.dataUrl, alt: `${noun} ${n} from your photo`, class: "crop" }) : null,
      el("div", {}, total > 1 ? el("h3", {}, `${noun} ${n}`) : null, steps),
    ),
    body,
  );
  return { n, kind: "auto", image, root, stepsRoot: steps, steps: new Steps(steps), body, key: `fig${n}`, picked: null, pickedAdded: false, expanded: false, figs: [] };
}

async function identifyFigure(g, signal) {
  const { steps, image } = g;

  // 0. Whole minifigure or a single part? Brickognize's general recognizer
  //    compares the photo with figures and parts together; whichever kind
  //    looks most alike wins, and the part's catalog category says which part.
  if (g.kind === "auto") {
    const s0 = steps.add("Working out whether this is a whole minifigure or a part");
    try {
      const { items } = await brickognizeSearch((g.tight || image).blob, { what: "", topK: 20, minScore: 0.1, signal });
      g.kind = whatIsIt(items);
      s0.done(`looks like ${kindPhrase(g.kind)}`);
    } catch (err) {
      if (signal.aborted) return;
      g.kind = "fig";
      s0.fail("couldn't tell; searching as a whole minifigure");
    }
  }
  if (g.n > 0) {
    const h = g.root.querySelector(".group-head h3");
    if (h) h.textContent = `${g.n}. ${isFigKind(g.kind) ? "Minifigure" : PART_KINDS[g.kind]?.label || "Part"}`;
  }
  const kind = g.kind;
  const isPart = !isFigKind(kind);
  const query = isPart && g.tight ? g.tight : image; // a part is searched without the margin
  let candidates = [];
  let analysis = null;
  let found = null; // where Brickognize saw the figure or part in the image
  const notes = [];

  // 1. Photo search. Brickognize ranks catalog items by how they look, so every
  //    candidate, including the extra ones, is a photo look-alike, not a name match.
  const s1 = steps.add(isPart ? "Searching the BrickLink parts catalog by photo" : "Searching the BrickLink catalog by photo");
  try {
    const r = await brickognizeSearch(query.blob, { what: isPart ? "parts" : "figs", topK: isPart ? 50 : 30, minScore: isPart ? 0.15 : 0.2, signal });
    found = r.box;
    candidates = r.items;
    g.compare = closeUp(query, found);
    if (isPart && kind !== "part") {
      const same = candidates.filter((c) => c.kind === kind);
      if (same.length) candidates = same;
      else if (candidates.length) notes.push(`None of the look-alikes is catalogued as a ${kindLabel(kind)}, so these are the closest parts of any kind.`);
    }
    candidates = candidates.slice(0, 30);
    s1.done(`${candidates.length} look-alike${candidates.length === 1 ? "" : "s"}`);
  } catch (err) {
    if (signal.aborted) return;
    s1.fail(err.message.includes("Failed to fetch") ? "couldn't reach the photo search" : err.message);
    notes.push("The photo search couldn't be reached. Try again when you're online, or search by name below.");
    g.searchFailed = true;
  }

  // 2. More look-alikes by the torso, the most distinctive part of a figure:
  //    for a whole figure, other figures whose torso looks like this one; for a
  //    torso, the figures it looks like it comes from.
  const torso = isPart ? (kind === "torso" || candidates[0]?.kind === "torso" ? query : null) : torsoOf(image, found);
  if (torso && candidates.length) {
    const s2 = steps.add(isPart ? "Finding minifigures with a torso like this" : "Finding figures with a torso like this one");
    try {
      const { items } = await brickognizeSearch(torso.blob, { what: "figs", topK: 12, minScore: 0.25, signal });
      if (isPart) {
        g.figs = items.slice(0, 8);
        s2.done(`${g.figs.length} figure${g.figs.length === 1 ? "" : "s"}`);
      } else {
        const fresh = items.filter((c) => !candidates.some((k) => sameFigure(k, c))).slice(0, 8);
        fresh.forEach((c) => (c.via = "torso"));
        candidates = [...candidates, ...fresh];
        s2.done(`${fresh.length} more`);
      }
    } catch (err) {
      if (signal.aborted) return;
      s2.fail(err.message.includes("Failed to fetch") ? "couldn't reach the photo search" : err.message);
    }
  }

  // 3. Claude compares the photo with the best candidates' pictures.
  if (claudeKey() && candidates.length) {
    const s3 = steps.add(`Claude is comparing the ${isPart ? kindLabel(kind) : "figure"} with the catalog pictures`);
    const main = candidates.filter((c) => !c.via);
    const extra = candidates.filter((c) => c.via);
    const judged = [...main.slice(0, 10), ...extra.slice(0, 4)];
    try {
      analysis = await analyzeWithClaude(claudeKey(), query, judged, { signal, kind });
      // Rankings refer to `judged`; point them at the full list.
      analysis.rankings = analysis.rankings.map((r) => ({ ...r, index: candidates.indexOf(judged[r.index]) }));
      s3.done(analysis.best_guess ? `looks like: ${analysis.best_guess}` : "done");
    } catch (err) {
      if (signal.aborted) return;
      s3.fail(describeClaudeError(err));
    }
  }

  if (signal.aborted) return;
  g.ranked = rank(candidates, analysis);
  g.analysis = analysis;
  g.notes = notes;
  renderGroup(g);
  rerenders.set(g.key, () => renderGroup(g));
}

/**
 * Your photo cropped to what Brickognize found in it, for comparing with the
 * results at the same size. Falls back to the whole image.
 */
function closeUp(image, found) {
  if (!found || !image.full) return image.dataUrl;
  const k = found.width ? image.width / found.width : 1;
  const b = { x0: found.x0 * k, y0: found.y0 * k, x1: found.x1 * k, y1: found.y1 * k };
  if (b.x1 - b.x0 < 16 || b.y1 - b.y0 < 16) return image.dataUrl;
  return cropPhoto(image, b, { margin: 0.06, maxSide: 1200 }).dataUrl;
}

/** Decide from the general recognizer's look-alikes what the photo shows. */
function whatIsIt(items) {
  const best = (type) =>
    items.filter((c) => c.kind !== "set" && (type === "fig") === (c.kind === "fig")).sort((a, b) => (b.score ?? 0) - (a.score ?? 0))[0];
  const fig = best("fig");
  const part = best("part");
  if (!part) return "fig";
  if (!fig || part.score > fig.score) return part.kind;
  return "fig";
}

/**
 * The torso band of an upright minifigure, cropped from its image, or null when
 * the figure isn't standing upright (then the band would be a guess).
 * `found` is the figure's box from Brickognize, in the image's pixels.
 */
function torsoOf(image, found) {
  if (!found || !image.full) return null;
  const k = found.width ? image.width / found.width : 1;
  const b = { x0: found.x0 * k, y0: found.y0 * k, x1: found.x1 * k, y1: found.y1 * k };
  const w = b.x1 - b.x0;
  const h = b.y1 - b.y0;
  if (w < 24 || h < 1.4 * w) return null;
  return cropPhoto(image, { x0: b.x0, x1: b.x1, y0: b.y0 + h * 0.32, y1: b.y0 + h * 0.62 }, { margin: 0.04, maxSide: 800 });
}

function sameFigure(a, b) {
  return a.key === b.key || (a.name && b.name && a.name.toLowerCase() === b.name.toLowerCase());
}

function rank(candidates, analysis) {
  const ranked = candidates.map((c, i) => ({ ...c, judge: analysis?.rankings.find((r) => r.index === i) || null }));
  if (analysis) {
    ranked.sort((a, b) => (b.judge?.confidence ?? -1) - (a.judge?.confidence ?? -1) || !!a.via - !!b.via || (b.score ?? -1) - (a.score ?? -1));
  } else {
    // Whole-figure look-alikes first, then the figures found by their torso.
    ranked.sort((a, b) => !!a.via - !!b.via || (b.score ?? -1) - (a.score ?? -1));
  }
  return ranked;
}

// ---------- rendering ----------
function renderGroup(g) {
  const { body, ranked, analysis } = g;
  body.innerHTML = "";
  body.append(kindRow(g));

  if (analysis) {
    body.append(
      el("div", { class: "summary" },
        el("strong", {}, analysis.best_guess || "Claude's read"),
        analysis.theme ? el("span", { class: "theme" }, ` · ${analysis.theme}`) : null,
        el("p", {}, analysis.description),
      ),
    );
  }

  if (!ranked.length && g.searchFailed) {
    body.append(el("p", { class: "empty" }, g.notes.join(" ")));
    return;
  }
  if (!ranked.length) {
    body.append(el("p", { class: "empty" }, isFigKind(g.kind)
      ? "No catalog matches came back. Try a sharper photo of the figure standing upright against a plain background, or search by name below."
      : "No catalog matches came back. Try a sharper, close-up photo of just the part against a plain background, or search by name below."));
    if (g.notes?.length) body.append(el("p", { class: "hint" }, g.notes.join(" ")));
    return;
  }

  const picked = g.picked && ranked.find((c) => c.key === g.picked);
  if (picked) {
    body.append(el("p", { class: "pick-note" }, `✓ You identified this ${isFigKind(g.kind) ? "figure" : "part"} as:`));
    body.append(el("div", { class: "matches" }, card(picked, { group: g })));
    const others = el("button", { type: "button", class: "linkish" }, g.expanded ? "Hide other matches" : `Show the other ${ranked.length - 1} matches`);
    others.addEventListener("click", () => {
      g.expanded = !g.expanded;
      renderGroup(g);
    });
    body.append(others);
    if (g.expanded) {
      body.append(el("div", { class: "matches" }, ranked.filter((c) => c !== picked).map((c) => card(c, { group: g }))));
    }
    appendFigs(g);
    return;
  }

  body.append(el("p", { class: "hint" }, `Pick the right one with “This is it”. ${ranked.length > 1 ? `${ranked.length} possible matches by how they look, best first.` : ""}`));
  const shown = g.expanded ? ranked : ranked.slice(0, SHOW_FIRST);
  const isConfidentTop = (c) => (analysis ? (c.judge?.confidence ?? 0) >= 50 : c.score != null);
  body.append(el("div", { class: "matches" }, shown.map((c, i) => card(c, { group: g, isTop: i === 0 && isConfidentTop(c) }))));
  if (ranked.length > SHOW_FIRST) {
    const more = el("button", { type: "button", class: "linkish" }, g.expanded ? "Show fewer" : `Show ${ranked.length - SHOW_FIRST} more matches`);
    more.addEventListener("click", () => {
      g.expanded = !g.expanded;
      renderGroup(g);
    });
    body.append(more);
  }
  if (g.notes?.length) body.append(el("p", { class: "hint" }, g.notes.join(" ")));
  appendFigs(g);
}

/** "Looks like a torso. Not right? Search as: Minifigure · Legs · …" */
function kindRow(g) {
  const row = el("div", { class: "kind-row" },
    el("span", {}, g.chosen ? `Searched as ${kindPhrase(g.kind)}.` : `Looks like ${kindPhrase(g.kind)}.`),
    el("span", { class: "hint" }, " Not right? Search as:"),
  );
  for (const [k, label] of KIND_CHOICES) {
    if (k === g.kind) continue;
    const b = el("button", { type: "button", class: "tool" }, label);
    b.addEventListener("click", () => researchAs(g, k));
    row.append(b);
  }
  return row;
}

/** For a torso photo: the minifigures that look like they wear it. */
function appendFigs(g) {
  if (!g.figs?.length) return;
  g.body.append(
    el("h4", { class: "subhead" }, "Minifigures with a torso like this"),
    el("p", { class: "hint" }, "Found by how the torso looks."),
    el("div", { class: "matches" }, g.figs.map((c) => card(c, { label: "Torso similarity", photo: g.compare || g.image.dataUrl }))),
  );
}

/**
 * One candidate. In a figure group it offers "This is it"; elsewhere (name
 * search) "Add to collection". Either way it is flagged when it's already in
 * the collection.
 */
function card(c, { group = null, isTop = false, label = null, photo = group ? group.compare || group.image.dataUrl : null } = {}) {
  const id = c.bricklinkId || c.rebrickableId;
  const simLabel = label || (c.via === "torso" ? "Torso similarity" : "Photo similarity");
  const owned = collection.has(c);
  const isPick = group && group.picked === c.key;

  const meter = c.judge
    ? meterEl(c.judge.confidence, "Claude match")
    : c.score != null
      ? meterEl(Math.round(c.score * 100), simLabel)
      : null;
  const verdict = c.judge ? el("span", { class: `verdict ${c.judge.verdict}` }, verdictText(c.judge.verdict)) : null;

  let action;
  if (group) {
    if (isPick) {
      action = el("button", { type: "button", class: "save" }, "Undo");
      action.addEventListener("click", () => {
        if (group.pickedAdded) collection.remove(c);
        group.picked = null;
        group.pickedAdded = false;
        renderGroup(group);
      });
    } else {
      action = el("button", { type: "button", class: "pick" }, "This is it");
      action.addEventListener("click", () => {
        if (group.picked && group.pickedAdded) {
          const prev = group.ranked.find((x) => x.key === group.picked);
          if (prev) collection.remove(prev);
        }
        group.pickedAdded = !collection.has(c);
        collection.add(c);
        group.picked = c.key;
        group.expanded = false;
        renderGroup(group);
      });
    }
  } else {
    action = el("button", { type: "button", class: "save" }, owned ? "In your collection" : "Add to collection");
    action.disabled = owned;
    action.addEventListener("click", () => collection.add(c));
  }

  const badges = [
    isPick ? el("span", { class: "badge pick-badge" }, "Your pick") : isTop ? el("span", { class: "badge" }, "Best match") : null,
    owned ? el("span", { class: "badge owned" }, "✓ In your collection") : null,
    c.via === "torso" ? el("span", { class: "badge soft" }, "Similar torso") : null,
  ].filter(Boolean);

  const thumb = el("button", { type: "button", class: "thumb", "aria-label": `Larger picture of ${c.name}` },
    c.imageUrl ? el("img", { src: c.imageUrl, alt: "", loading: "lazy", referrerpolicy: "no-referrer" }) : el("span", {}, "no picture"));
  const node = el("article", { class: `match${isTop ? " top" : ""}${isPick ? " picked" : ""}${owned ? " owned" : ""}`, "data-key": c.key },
    thumb,
    el("div", { class: "info" },
      badges.length ? el("div", { class: "badges" }, badges) : null,
      el("h4", {}, c.name),
      el("p", { class: "meta" }, [id, c.category, `via ${c.source}`].filter(Boolean).join(" · ")),
      c.sets?.length ? el("p", { class: "meta" }, `In set${c.sets.length > 1 ? "s" : ""} ${c.sets.join(", ")}`) : null,
      verdict,
      meter,
      c.judge?.reason ? el("p", { class: "reason" }, c.judge.reason) : null,
      el("p", { class: "links" }, ...linkList(catalogLinks(c))),
      action,
    ),
    c.figCount ? figsButton(c) : null,
  );
  viewer.attach(node, c, { photo, button: thumb });
  return node;
}

/** A catalog part's "Used in N minifigures" list, opened on demand. */
function figsButton(part) {
  const wrap = el("div", { class: "figs-of" });
  const n = part.figCount;
  const btn = el("button", { type: "button", class: "linkish" }, `Used in ${n.toLocaleString()} minifigure${n === 1 ? "" : "s"}`);
  btn.setAttribute("aria-expanded", "false");
  let list = null;
  btn.addEventListener("click", async () => {
    const open = btn.getAttribute("aria-expanded") !== "true";
    btn.setAttribute("aria-expanded", String(open));
    if (!open) {
      list?.remove();
      list = null;
      return;
    }
    list = el("div", { class: "figs-of" }, el("p", { class: "hint" }, "Loading…"));
    wrap.append(list);
    try {
      const figs = await figuresWithPart(part);
      list.innerHTML = "";
      figs.forEach((f) => list.append(card(f)));
      if (n > figs.length) list.append(el("p", { class: "hint" }, `Showing ${figs.length} of ${n.toLocaleString()}; the Rebrickable link lists them all.`));
    } catch (err) {
      list.innerHTML = "";
      list.append(el("p", { class: "hint" }, `The figure list couldn't load (${err.message}).`));
    }
  });
  wrap.prepend(btn);
  return wrap;
}

function verdictText(v) {
  return { exact: "Exact match", variant: "Same character, other version", different: "Different figure" }[v] || v;
}

/** Green from 90%, orange 75–89%, red below 75%. */
export function confidenceLevel(pct) {
  return pct >= 90 ? "high" : pct >= 75 ? "medium" : "low";
}

function meterEl(pct, label) {
  const level = confidenceLevel(pct);
  return el("div", { class: `meter ${level}`, role: "meter", "aria-valuemin": "0", "aria-valuemax": "100", "aria-valuenow": String(pct), "aria-label": label },
    el("div", { class: "bar" }, el("span", { style: `width:${pct}%` })),
    el("span", { class: "pct" }, `${label} `, el("b", {}, `${pct}%`)),
  );
}

function linkList(links) {
  return links.map((l) =>
    el("a", { href: l.url, target: "_blank", rel: "noopener", title: l.hint ? `${l.label}: minifigures in ${l.hint}` : l.label },
      l.label, l.hint ? el("small", {}, ` (${l.hint})`) : null),
  );
}

function showError(msg) {
  $("#error").textContent = msg;
  $("#error").hidden = false;
}

class Steps {
  constructor(root) {
    this.root = root;
    root.innerHTML = "";
    root.hidden = false;
  }
  add(text) {
    const li = el("li", { class: "working" }, el("span", { class: "label" }, text), el("span", { class: "detail" }, ""));
    this.root.append(li);
    const set = (cls, detail) => {
      li.className = cls;
      li.querySelector(".detail").textContent = detail ? ` — ${detail}` : "";
    };
    return { done: (d) => set("ok", d), fail: (d) => set("fail", d) };
  }
}

// ---------- manual name search ----------
const PLACEHOLDERS = {
  fig: ["e.g. Luke Skywalker Hoth, Bunny Suit, 75192", "Minifigure name, theme or set number"],
  torso: ["e.g. bunny suit, police jacket, dark blue", "Torso print, colour or part number"],
  legs: ["e.g. dark blue, skirt, short legs", "Legs print, colour or part number"],
  head: ["e.g. beard, smile glasses, dual sided", "Head print, colour or part number"],
  headgear: ["e.g. ponytail, police cap, helmet visor", "Hair or headgear name, colour or part number"],
  accessory: ["e.g. lightsaber, cape, magnifying glass", "Accessory name, colour or part number"],
  part: ["e.g. bunny suit torso, cape, 3626c", "Part name, colour or part number"],
};
function updateNameKind() {
  const [ph, label] = PLACEHOLDERS[nameKind] || PLACEHOLDERS.fig;
  $("#nameQuery").placeholder = ph;
  $("#nameQuery").setAttribute("aria-label", label);
}
chooser($("#nameKind"), () => nameKind, (k) => {
  nameKind = k;
  localStorage.setItem(KEYS.nameKind, k);
  updateNameKind();
  if (isFigKind(k)) loadCatalog().catch(() => {});
  else loadParts().catch(() => {});
  if ($("#nameQuery").value.trim()) $("#nameSearch").requestSubmit();
});
updateNameKind();

$("#nameSearch").addEventListener("submit", async (e) => {
  e.preventDefault();
  const q = $("#nameQuery").value.trim();
  if (!q) return;
  const kind = nameKind;
  const forFigs = isFigKind(kind);
  const out = $("#nameResults");
  out.innerHTML = "";
  const status = el("p", { class: "hint", "aria-live": "polite" }, "Searching…");
  out.append(status);
  let limit = 24;
  const grid = el("div", { class: "matches" });
  const more = el("button", { type: "button", class: "linkish" }, "Show more");
  // A BrickLink-style id (sw0001a, col097, hp150…): Rebrickable's data doesn't carry those,
  // so show that BrickLink catalog entry directly.
  const blId = forFigs && /^[a-z]{2,4}\d{3,5}[a-z]?$/i.test(q) ? q.toLowerCase() : null;
  const noun = forFigs ? ["figure", "figures"] : kind === "part" ? ["part", "parts"] : [kindLabel(kind), PART_KINDS[kind].plural];
  let last = null;
  const draw = () => {
    if (!last) return;
    const { total, partial, results } = last;
    grid.innerHTML = "";
    if (blId) {
      grid.append(card({ key: `bl:${blId}`, source: "BrickLink", bricklinkId: blId, name: `BrickLink item ${blId}`, imageUrl: bricklinkImage(blId), score: null }));
    }
    results.forEach((c) => grid.append(card(c)));
    status.textContent = !total && blId
      ? `“${q}” looks like a BrickLink id — here's its BrickLink entry.`
      : !total
        ? forFigs
          ? `No figures match “${q}”. Try fewer or different words — a character name, theme, year or set number.`
          : `No ${noun[1]} match “${q}”. Try fewer or different words — a print, colour or part number${kind === "part" ? "" : ", or another kind of part"}.`
        : `${total.toLocaleString()} ${total === 1 ? noun[0] : noun[1]}${partial ? " matching some of your words" : ""}` +
          (total > results.length ? `, showing ${results.length}` : "");
    more.hidden = total <= results.length;
  };
  const show = async () => {
    last = forFigs ? await searchCatalog(q, { limit }) : await searchParts(q, { kind: kind === "part" ? null : kind, limit });
    draw();
  };
  more.addEventListener("click", () => {
    limit += 24;
    show();
  });
  out.append(grid, more, el("p", { class: "links" }, "Also search on: ", ...linkList(catalogLinks({ name: q, kind: forFigs ? "fig" : "part" }))));
  rerenders.set("names", draw);
  try {
    await show();
  } catch (err) {
    status.textContent = `The ${forFigs ? "" : "parts "}catalog couldn't load (${err.message}). Check your connection and try again.`;
  }
});
// Start fetching the catalog in the background so the first search is quick.
$("#nameQuery").addEventListener("focus", () => (isFigKind(nameKind) ? loadCatalog() : loadParts()).catch(() => {}), { once: true });

// ---------- the collection ----------
let groupBy = localStorage.getItem("minifig.groupBy") || "theme";
const closedGroups = new Set(); // groups the person collapsed, kept across re-renders
chooser($("#groupBy"), () => groupBy, (k) => {
  groupBy = k;
  localStorage.setItem("minifig.groupBy", k);
  renderCollection();
});
$("#colFilter").addEventListener("input", () => renderCollection());
$("#colToggle").addEventListener("click", () => {
  const groups = [...document.querySelectorAll("#saved .col-group")];
  const collapse = groups.some((d) => d.open);
  groups.forEach((d) => {
    d.open = !collapse;
    if (collapse) closedGroups.add(d.dataset.key);
    else closedGroups.delete(d.dataset.key);
  });
  $("#colToggle").textContent = collapse ? "Expand all" : "Collapse all";
});

function renderCollection() {
  const saved = collection.list();
  const root = $("#saved");
  root.innerHTML = "";
  $("#savedCount").textContent = saved.length ? `(${saved.length})` : "";
  $("#colTools").hidden = !saved.length;
  if (!saved.length) {
    root.append(el("p", { class: "hint" }, "Figures and parts you identify (“This is it”) or add from search appear here. Sign in to keep them on all your devices."));
    return;
  }
  const filter = $("#colFilter").value.trim();
  const groups = organize(saved, groupBy, filter);
  const shown = groups.reduce((n, g) => n + g.items.length, 0);
  if (!shown) {
    root.append(el("p", { class: "hint" }, `Nothing in your collection matches “${filter}”.`));
    $("#colToggle").hidden = true;
    return;
  }
  if (filter) root.append(el("p", { class: "hint" }, `${shown} of ${saved.length} match “${filter}”.`));

  for (const g of groups) {
    const list = el("div", { class: "saved-list" }, g.items.map(savedItem));
    if (!g.title) {
      root.append(list);
      continue;
    }
    const d = el("details", { class: "col-group", "data-key": g.key },
      el("summary", {},
        el("strong", {}, g.title),
        el("span", { class: "n" }, String(g.items.length)),
        g.note ? el("span", { class: "gnote" }, g.note) : null,
      ),
      list,
    );
    d.open = !closedGroups.has(g.key) || !!filter; // a filter opens every group it matches
    d.addEventListener("toggle", () => {
      if (d.open) closedGroups.delete(g.key);
      else closedGroups.add(g.key);
    });
    root.append(d);
  }
  const grouped = groups.some((g) => g.title);
  $("#colToggle").hidden = !grouped || groups.length < 2;
  $("#colToggle").textContent = [...root.querySelectorAll(".col-group")].some((d) => d.open) ? "Collapse all" : "Expand all";
}

function savedItem(s) {
  const d = describe(s);
  const rm = el("button", { type: "button", class: "remove", "aria-label": `Remove ${s.name}` }, "Remove");
  rm.addEventListener("click", () => collection.remove(s));
  const zoom = el("button", { type: "button", class: "zoom", "aria-label": `Larger picture of ${s.name}` },
    s.imageUrl ? el("img", { src: s.imageUrl, alt: "", loading: "lazy", referrerpolicy: "no-referrer" }) : el("span", { class: "noimg" }));
  // What the item's group doesn't already say.
  const where = [
    groupBy !== "theme" && d.isFig && d.theme !== "Theme unknown" ? d.theme : null,
    d.subtheme,
    groupBy !== "character" && d.isFig ? d.character : null,
    !d.isFig && groupBy !== "type" ? d.type.replace(/s$/, "") : null,
    d.year,
  ].filter(Boolean);
  const item = el("div", { class: "saved-item" },
    zoom,
    el("div", {},
      el("strong", {}, s.name),
      where.length ? el("span", { class: "where-in" }, where.join(" · ")) : null,
      el("span", { class: "meta" }, [s.bricklinkId || s.rebrickableId, groupBy === "added" || !s.savedAt ? null : `added ${new Date(s.savedAt).toLocaleDateString()}`].filter(Boolean).join(" · ")),
      el("span", { class: "links" }, ...linkList(catalogLinks(s))),
    ),
    rm,
  );
  viewer.attach(item, s, { button: zoom });
  return item;
}
collection.onChange(() => {
  renderCollection();
  for (const fn of rerenders.values()) fn();
});
renderCollection();
updateTools();

// ---------- tiny DOM helper ----------
function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  for (const child of children.flat()) {
    if (child == null || child === false) continue;
    node.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return node;
}
