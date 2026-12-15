import { brickognizeSearch, catalogLinks, preparePhoto, cropPhoto, bricklinkImage } from "./sources.js";
import { searchCatalog, loadCatalog } from "./catalog.js";
import { analyzeWithClaude, detectFigures, describeClaudeError } from "./claude.js";
import * as collection from "./collection.js";

const $ = (sel) => document.querySelector(sel);
const KEYS = { claude: "minifig.claudeKey" };
const STRONG_MATCH = 75; // Claude confidence above which we skip the extra catalog search
const SHOW_FIRST = 5; // candidates shown per figure before "Show more"
const MIN_BOX = 0.03; // smallest box, as a share of the photo's width/height

let photo = null;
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
  const parts = ["Photo search: Brickognize (BrickLink catalog) + built-in catalog"];
  parts.push(claudeKey() ? "Claude visual check: on" : "Claude visual check: off (add a key in Settings)");
  $("#modeNote").textContent = parts.join(" · ");
}
updateModeNote();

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
  $("#boxHint").textContent = "Claude is looking for minifigures in your photo…";
  try {
    const found = await detectFigures(claudeKey(), photo);
    boxes = found.map(({ x0, y0, x1, y1 }) => ({ x0, y0, x1, y1 }));
    setDrawMode(false);
    renderBoxes(
      null,
      found.length
        ? `Claude found ${found.length} figure${found.length === 1 ? "" : "s"}. Remove a wrong box with ×, or tap “Mark figures” to add one.`
        : "Claude didn't find a minifigure. Mark them yourself, or identify the whole photo.",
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
  $("#drawMode").textContent = on ? "Done marking" : boxes.length ? "Mark more figures" : "Mark figures";
  renderBoxes();
}

function updateTools() {
  $("#autoFind").hidden = !claudeKey();
  $("#clearBoxes").hidden = !boxes.length;
  const n = boxes.length;
  $("#identify").textContent = n > 1 ? `Identify ${n} figures` : "Identify";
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
      ? "Drag a box around each minifigure. Tap × to remove a box."
      : boxes.length
        ? `${boxes.length} figure${boxes.length === 1 ? "" : "s"} marked; each is identified separately.`
        : `Several minifigures in the photo? Tap “Mark figures” and drag a box around each one${claudeKey() ? ", or let Claude find them" : ""}. Otherwise the whole photo is treated as one figure.`);
  if (!drawMode) $("#drawMode").textContent = boxes.length ? "Mark more figures" : "Mark figures";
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
    list.append(g.root);
    return g;
  });
  $("#results").hidden = false;
  $("#resultsTitle").textContent = regions.length > 1 ? `2. Matches for ${regions.length} figures` : "2. Matches";
  $("#results").scrollIntoView({ behavior: "smooth", block: "start" });

  for (const g of groups) {
    if (signal.aborted) return;
    await identifyFigure(g, signal);
  }
}

function figureGroup(n, total, image, cropped) {
  const steps = el("ol", { class: "steps", "aria-live": "polite" });
  const body = el("div", { class: "group-body" });
  const root = el("section", { class: "figure-group", "aria-label": `Figure ${n}` },
    el("div", { class: "group-head" },
      cropped || total > 1 ? el("img", { src: image.dataUrl, alt: `Figure ${n} from your photo`, class: "crop" }) : null,
      el("div", {}, total > 1 ? el("h3", {}, `Figure ${n}`) : null, steps),
    ),
    body,
  );
  return { n, image, root, steps: new Steps(steps), body, key: `fig${n}`, picked: null, pickedAdded: false, expanded: false };
}

async function identifyFigure(g, signal) {
  const { steps, image } = g;
  let candidates = [];
  let analysis = null;
  const notes = [];

  // 1. Photo search against the BrickLink catalog
  const s1 = steps.add("Searching the BrickLink catalog by photo");
  try {
    candidates = (await brickognizeSearch(image.blob, { signal })).slice(0, 8);
    s1.done(`${candidates.length} look-alike${candidates.length === 1 ? "" : "s"}`);
  } catch (err) {
    if (signal.aborted) return;
    s1.fail(err.message.includes("Failed to fetch") ? "couldn't reach the photo search" : err.message);
    notes.push("The photo search couldn't be reached, so results rely on the other sources.");
  }

  // 2. More choices: figures in the built-in catalog with names like the best look-alikes
  if (candidates.length) {
    const s2 = steps.add("Adding similar figures from the catalog");
    try {
      const similar = await searchQueries(candidates.slice(0, 2).map((c) => c.name), 4);
      const fresh = similar.filter((c) => !candidates.some((k) => sameFigure(k, c))).slice(0, 6);
      fresh.forEach((c) => (c.similar = true));
      candidates = [...candidates, ...fresh];
      s2.done(`${fresh.length} more`);
    } catch (err) {
      s2.fail(err.message);
    }
  }

  // 3. Claude compares the photo with every candidate's picture
  if (claudeKey()) {
    const s3 = steps.add("Claude is comparing the figure with the catalog pictures");
    try {
      analysis = await analyzeWithClaude(claudeKey(), image, candidates.slice(0, 14), { signal });
      s3.done(analysis.best_guess ? `looks like: ${analysis.best_guess}` : "done");
    } catch (err) {
      if (signal.aborted) return;
      s3.fail(describeClaudeError(err));
    }
  }

  // 4. Not a confident match? Search the catalog with Claude's terms, then re-check.
  const top = analysis ? Math.max(0, ...analysis.rankings.map((r) => r.confidence)) : 0;
  if (analysis?.search_queries?.length && top < STRONG_MATCH) {
    const s4 = steps.add("Searching the catalog with Claude's description");
    try {
      const extra = await searchQueries(analysis.search_queries.slice(0, 3), 4);
      const fresh = extra.filter((c) => !candidates.some((k) => sameFigure(k, c))).slice(0, 8);
      s4.done(`${fresh.length} more candidate${fresh.length === 1 ? "" : "s"}`);
      if (fresh.length) {
        candidates = [...candidates.slice(0, 12), ...fresh];
        const s5 = steps.add("Claude is re-checking with the new candidates");
        try {
          analysis = await analyzeWithClaude(claudeKey(), image, candidates, { signal });
          s5.done("done");
        } catch (err) {
          if (signal.aborted) return;
          s5.fail(describeClaudeError(err));
        }
      }
    } catch (err) {
      s4.fail(err.message);
    }
  }

  if (signal.aborted) return;
  g.ranked = rank(candidates, analysis);
  g.analysis = analysis;
  g.notes = notes;
  renderGroup(g);
  rerenders.set(g.key, () => renderGroup(g));
}

async function searchQueries(queries, perQuery) {
  const lists = await Promise.all(queries.map((q) => searchCatalog(q, { limit: perQuery }).then((r) => r.results)));
  // Interleave so each query contributes its best hits first.
  const seen = new Set();
  const out = [];
  for (let i = 0; i < perQuery; i++) {
    for (const list of lists) {
      const c = list[i];
      if (c && !seen.has(c.key)) {
        seen.add(c.key);
        out.push(c);
      }
    }
  }
  return out;
}

function sameFigure(a, b) {
  return a.key === b.key || (a.name && b.name && a.name.toLowerCase() === b.name.toLowerCase());
}

function rank(candidates, analysis) {
  const ranked = candidates.map((c, i) => ({ ...c, judge: analysis?.rankings.find((r) => r.index === i) || null }));
  if (analysis) {
    ranked.sort((a, b) => (b.judge?.confidence ?? -1) - (a.judge?.confidence ?? -1) || (b.score ?? -1) - (a.score ?? -1));
  } else {
    ranked.sort((a, b) => (b.score ?? -1) - (a.score ?? -1)); // photo look-alikes first, then similar names
  }
  return ranked;
}

// ---------- rendering ----------
function renderGroup(g) {
  const { body, ranked, analysis } = g;
  body.innerHTML = "";

  if (analysis) {
    body.append(
      el("div", { class: "summary" },
        el("strong", {}, analysis.best_guess || "Claude's read"),
        analysis.theme ? el("span", { class: "theme" }, ` · ${analysis.theme}`) : null,
        el("p", {}, analysis.description),
      ),
    );
  }

  if (!ranked.length) {
    body.append(el("p", { class: "empty" },
      "No catalog matches came back. Try a sharper photo of the figure standing upright against a plain background, or search by name below."));
    return;
  }

  const picked = g.picked && ranked.find((c) => c.key === g.picked);
  if (picked) {
    body.append(el("p", { class: "pick-note" }, "✓ You identified this figure as:"));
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
    return;
  }

  body.append(el("p", { class: "hint" }, `Pick the right one with “This is it”. ${ranked.length > 1 ? `${ranked.length} possible matches, best first.` : ""}`));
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
}

/**
 * One candidate. In a figure group it offers "This is it"; elsewhere (name
 * search) "Add to collection". Either way it is flagged when it's already in
 * the collection.
 */
function card(c, { group = null, isTop = false } = {}) {
  const id = c.bricklinkId || c.rebrickableId;
  const owned = collection.has(c);
  const isPick = group && group.picked === c.key;

  const meter = c.judge
    ? meterEl(c.judge.confidence, "Claude match")
    : c.score != null
      ? meterEl(Math.round(c.score * 100), "Photo similarity")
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
    c.similar && !c.judge ? el("span", { class: "badge soft" }, "Similar name") : null,
  ].filter(Boolean);

  return el("article", { class: `match${isTop ? " top" : ""}${isPick ? " picked" : ""}${owned ? " owned" : ""}`, "data-key": c.key },
    el("div", { class: "thumb" }, c.imageUrl ? el("img", { src: c.imageUrl, alt: c.name, loading: "lazy", referrerpolicy: "no-referrer" }) : el("span", {}, "no picture")),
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
  );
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
$("#nameSearch").addEventListener("submit", async (e) => {
  e.preventDefault();
  const q = $("#nameQuery").value.trim();
  if (!q) return;
  const out = $("#nameResults");
  out.innerHTML = "";
  const status = el("p", { class: "hint", "aria-live": "polite" }, "Searching…");
  out.append(status);
  let limit = 24;
  const grid = el("div", { class: "matches" });
  const more = el("button", { type: "button", class: "linkish" }, "Show more");
  // A BrickLink-style id (sw0001a, col097, hp150…): Rebrickable's data doesn't carry those,
  // so show that BrickLink catalog entry directly.
  const blId = /^[a-z]{2,4}\d{3,5}[a-z]?$/i.test(q) ? q.toLowerCase() : null;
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
        ? `No figures match “${q}”. Try fewer or different words — a character name, theme, year or set number.`
        : `${total.toLocaleString()} figure${total === 1 ? "" : "s"}${partial ? " matching some of your words" : ""}` +
          (total > results.length ? `, showing ${results.length}` : "");
    more.hidden = total <= results.length;
  };
  const show = async () => {
    last = await searchCatalog(q, { limit });
    draw();
  };
  more.addEventListener("click", () => {
    limit += 24;
    show();
  });
  out.append(grid, more, el("p", { class: "links" }, "Also search on: ", ...linkList(catalogLinks({ name: q }))));
  rerenders.set("names", draw);
  try {
    await show();
  } catch (err) {
    status.textContent = `The catalog couldn't load (${err.message}). Check your connection and try again.`;
  }
});
// Start fetching the catalog in the background so the first search is quick.
$("#nameQuery").addEventListener("focus", () => loadCatalog().catch(() => {}), { once: true });

// ---------- the collection ----------
function renderCollection() {
  const saved = collection.list();
  const root = $("#saved");
  root.innerHTML = "";
  $("#savedCount").textContent = saved.length ? `(${saved.length})` : "";
  if (!saved.length) {
    root.append(el("p", { class: "hint" }, "Figures you identify (“This is it”) or add from search appear here. Sign in to keep them on all your devices."));
    return;
  }
  saved.forEach((s) => {
    const rm = el("button", { type: "button", class: "remove", "aria-label": `Remove ${s.name}` }, "Remove");
    rm.addEventListener("click", () => collection.remove(s));
    root.append(
      el("div", { class: "saved-item" },
        s.imageUrl ? el("img", { src: s.imageUrl, alt: "", loading: "lazy", referrerpolicy: "no-referrer" }) : el("span", { class: "noimg" }),
        el("div", {},
          el("strong", {}, s.name),
          el("span", { class: "meta" }, [s.bricklinkId || s.rebrickableId, s.category].filter(Boolean).join(" · ")),
          el("span", { class: "links" }, ...linkList(catalogLinks(s))),
        ),
        rm,
      ),
    );
  });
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
