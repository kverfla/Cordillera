import { brickognizeSearch, catalogLinks, preparePhoto, bricklinkImage } from "./sources.js";
import { searchCatalog, loadCatalog } from "./catalog.js";
import { analyzeWithClaude, describeClaudeError } from "./claude.js";

const $ = (sel) => document.querySelector(sel);
const KEYS = { claude: "minifig.claudeKey", saved: "minifig.saved" };
const STRONG_MATCH = 75; // Claude confidence above which we skip the extra catalog search

let photo = null;
localStorage.removeItem("minifig.rebrickableKey"); // no longer used: name search is built in
let running = null;

// ---------- settings ----------
const claudeKeyInput = $("#claudeKey");
claudeKeyInput.value = localStorage.getItem(KEYS.claude) || "";
$("#settingsForm").addEventListener("submit", (e) => {
  e.preventDefault();
  saveKey(KEYS.claude, claudeKeyInput.value);
  $("#settingsSaved").textContent = "Saved on this device.";
  updateModeNote();
  setTimeout(() => ($("#settingsSaved").textContent = ""), 2500);
});
function saveKey(name, value) {
  value = value.trim();
  if (value) localStorage.setItem(name, value);
  else localStorage.removeItem(name);
}
const claudeKey = () => localStorage.getItem(KEYS.claude) || "";

function updateModeNote() {
  const parts = ["Photo search: Brickognize (BrickLink catalog)"];
  parts.push(claudeKey() ? "Claude visual check: on" : "Claude visual check: off (add a key in Settings)");
  $("#modeNote").textContent = parts.join(" · ");
}
updateModeNote();

// ---------- photo input ----------
const fileInput = $("#photo");
const drop = $("#drop");
fileInput.addEventListener("change", () => fileInput.files[0] && loadPhoto(fileInput.files[0]));
drop.addEventListener("dragover", (e) => {
  e.preventDefault();
  drop.classList.add("over");
});
drop.addEventListener("dragleave", () => drop.classList.remove("over"));
drop.addEventListener("drop", (e) => {
  e.preventDefault();
  drop.classList.remove("over");
  const file = [...e.dataTransfer.files].find((f) => f.type.startsWith("image/"));
  if (file) loadPhoto(file);
});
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
  $("#preview").src = photo.dataUrl;
  drop.classList.add("has-photo");
  $("#identify").disabled = false;
  $("#results").hidden = true;
  $("#error").hidden = true;
}

// ---------- pipeline ----------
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

  $("#identify").disabled = true;
  $("#error").hidden = true;
  $("#results").hidden = true;
  const steps = new Steps($("#steps"));
  const notes = [];

  let candidates = [];
  let analysis = null;

  // 1. Photo search against the BrickLink catalog
  const s1 = steps.add("Searching the BrickLink catalog by photo (Brickognize)");
  try {
    candidates = (await brickognizeSearch(photo.blob, { signal })).slice(0, 8);
    s1.done(`${candidates.length} look-alike${candidates.length === 1 ? "" : "s"} found`);
  } catch (err) {
    if (signal.aborted) return;
    s1.fail(err.message.includes("Failed to fetch") ? "couldn't reach Brickognize" : err.message);
    notes.push("The photo search service couldn't be reached, so results rely on the other sources.");
  }

  // 2. Claude compares the photo against those candidates
  if (claudeKey()) {
    const s2 = steps.add("Claude is comparing your photo with the catalog pictures");
    try {
      analysis = await analyzeWithClaude(claudeKey(), photo, candidates, { signal });
      s2.done(analysis.best_guess ? `looks like: ${analysis.best_guess}` : "done");
    } catch (err) {
      if (signal.aborted) return;
      s2.fail(describeClaudeError(err));
    }
  }

  // 3. Not a confident match? Search the bundled catalog with Claude's terms, then re-check.
  const top = analysis ? Math.max(0, ...analysis.rankings.map((r) => r.confidence)) : 0;
  if (analysis?.search_queries?.length && top < STRONG_MATCH) {
    const s3 = steps.add("Searching the minifig catalog for more candidates");
    try {
      const extra = await searchQueries(analysis.search_queries.slice(0, 3));
      const fresh = extra.filter((c) => !candidates.some((k) => sameFigure(k, c))).slice(0, 8);
      s3.done(`${fresh.length} more candidate${fresh.length === 1 ? "" : "s"}`);
      if (fresh.length) {
        candidates = [...candidates, ...fresh];
        const s4 = steps.add("Claude is re-checking with the new candidates");
        try {
          analysis = await analyzeWithClaude(claudeKey(), photo, candidates, { signal });
          s4.done("done");
        } catch (err) {
          if (signal.aborted) return;
          s4.fail(describeClaudeError(err));
        }
      }
    } catch (err) {
      if (signal.aborted) return;
      s3.fail(err.message);
    }
  }

  if (signal.aborted) return;
  render(candidates, analysis, notes);
}

async function searchQueries(queries) {
  const lists = await Promise.all(queries.map((q) => searchCatalog(q, { limit: 4 }).then((r) => r.results)));
  // Interleave so each query contributes its best hits first.
  const seen = new Set();
  const out = [];
  for (let i = 0; i < 4; i++) {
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

// ---------- rendering ----------
function render(candidates, analysis, notes) {
  const ranked = candidates.map((c, i) => ({ ...c, judge: analysis?.rankings.find((r) => r.index === i) || null }));
  if (analysis) {
    ranked.sort((a, b) => (b.judge?.confidence ?? -1) - (a.judge?.confidence ?? -1) || (b.score ?? 0) - (a.score ?? 0));
  } else {
    ranked.sort((a, b) => (b.score ?? 0) - (a.score ?? 0));
  }

  const summary = $("#summary");
  summary.innerHTML = "";
  if (analysis) {
    summary.append(
      el("h3", {}, analysis.best_guess || "Claude's read"),
      el("p", { class: "theme" }, analysis.theme || ""),
      el("p", {}, analysis.description),
    );
    if (analysis.best_guess) {
      summary.append(el("p", { class: "links" }, "Search for this name: ", ...linkList(catalogLinks({ name: analysis.best_guess }))));
    }
  }
  summary.hidden = !analysis;

  const list = $("#matches");
  list.innerHTML = "";
  if (!ranked.length) {
    list.append(
      el("p", { class: "empty" },
        "No catalog matches came back. Try a sharper photo of the figure standing upright against a plain background, or search by name below."),
    );
  }
  ranked.forEach((c, n) => list.append(card(c, n === 0 && (!analysis || (c.judge?.confidence ?? 0) >= 50))));

  $("#notes").textContent = notes.join(" ");
  $("#results").hidden = false;
  $("#results").scrollIntoView({ behavior: "smooth", block: "start" });
}

function card(c, isTop) {
  const id = c.bricklinkId || c.rebrickableId;
  const meter = c.judge
    ? meterEl(c.judge.confidence, "Claude match")
    : c.score != null
      ? meterEl(Math.round(c.score * 100), "Photo similarity")
      : null;
  const verdict = c.judge ? el("span", { class: `verdict ${c.judge.verdict}` }, verdictText(c.judge.verdict)) : null;
  const saveBtn = el("button", { type: "button", class: "save" }, isSaved(c) ? "Saved" : "Save to my figures");
  saveBtn.disabled = isSaved(c);
  saveBtn.addEventListener("click", () => {
    saveFigure(c);
    saveBtn.textContent = "Saved";
    saveBtn.disabled = true;
  });

  return el("article", { class: `match${isTop ? " top" : ""}` },
    el("div", { class: "thumb" }, c.imageUrl ? el("img", { src: c.imageUrl, alt: c.name, loading: "lazy", referrerpolicy: "no-referrer" }) : el("span", {}, "no picture")),
    el("div", { class: "info" },
      isTop ? el("span", { class: "badge" }, "Best match") : null,
      el("h4", {}, c.name),
      el("p", { class: "meta" }, [id, c.category, `via ${c.source}`].filter(Boolean).join(" · ")),
      c.sets?.length ? el("p", { class: "meta" }, `In set${c.sets.length > 1 ? "s" : ""} ${c.sets.join(", ")}`) : null,
      verdict,
      meter,
      c.judge?.reason ? el("p", { class: "reason" }, c.judge.reason) : null,
      el("p", { class: "links" }, ...linkList(catalogLinks(c))),
      saveBtn,
    ),
  );
}

function verdictText(v) {
  return { exact: "Exact match", variant: "Same character, other version", different: "Different figure" }[v] || v;
}

function meterEl(pct, label) {
  return el("div", { class: "meter", role: "meter", "aria-valuemin": "0", "aria-valuemax": "100", "aria-valuenow": String(pct), "aria-label": label },
    el("div", { class: "bar" }, el("span", { style: `width:${pct}%` })),
    el("span", { class: "pct" }, `${label} ${pct}%`),
  );
}

function linkList(links) {
  return links.map((l) => el("a", { href: l.url, target: "_blank", rel: "noopener" }, l.label));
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
  const more = el("button", { type: "button", class: "save" }, "Show more");
  // A BrickLink-style id (sw0001a, col097, hp150…): Rebrickable's data doesn't carry those,
  // so show that BrickLink catalog entry directly.
  const blId = /^[a-z]{2,4}\d{3,5}[a-z]?$/i.test(q) ? q.toLowerCase() : null;
  const show = async () => {
    const { total, partial, results } = await searchCatalog(q, { limit });
    grid.innerHTML = "";
    if (blId) {
      grid.append(card({ key: `bl:${blId}`, source: "BrickLink", bricklinkId: blId, name: `BrickLink item ${blId}`, imageUrl: bricklinkImage(blId), score: null }, false));
    }
    results.forEach((c) => grid.append(card(c, false)));
    status.textContent = !total && blId
      ? `“${q}” looks like a BrickLink id — here's its BrickLink entry.`
      : !total
      ? `No figures match “${q}”. Try fewer or different words — a character name, theme, year or set number.`
      : `${total.toLocaleString()} figure${total === 1 ? "" : "s"}${partial ? " matching some of your words" : ""}` +
        (total > results.length ? `, showing ${results.length}` : "");
    more.hidden = total <= results.length;
  };
  more.addEventListener("click", () => {
    limit += 24;
    show();
  });
  out.append(grid, more, el("p", { class: "links" }, "Also search on: ", ...linkList(catalogLinks({ name: q }))));
  try {
    await show();
  } catch (err) {
    status.textContent = `The catalog couldn't load (${err.message}). Check your connection and try again.`;
  }
});
// Start fetching the catalog in the background so the first search is quick.
$("#nameQuery").addEventListener("focus", () => loadCatalog().catch(() => {}), { once: true });

// ---------- saved figures ----------
function loadSaved() {
  try {
    return JSON.parse(localStorage.getItem(KEYS.saved) || "[]");
  } catch {
    return [];
  }
}
function isSaved(c) {
  return loadSaved().some((s) => s.key === c.key);
}
function saveFigure(c) {
  const saved = loadSaved();
  saved.unshift({
    key: c.key, name: c.name, imageUrl: c.imageUrl, source: c.source,
    bricklinkId: c.bricklinkId, rebrickableId: c.rebrickableId,
    bricklinkUrl: c.bricklinkUrl || null, rebrickableUrl: c.rebrickableUrl || null,
    savedAt: new Date().toISOString(),
  });
  localStorage.setItem(KEYS.saved, JSON.stringify(saved));
  renderSaved();
}
function renderSaved() {
  const saved = loadSaved();
  const root = $("#saved");
  root.innerHTML = "";
  $("#savedCount").textContent = saved.length ? `(${saved.length})` : "";
  if (!saved.length) {
    root.append(el("p", { class: "hint" }, "Figures you save appear here, on this device."));
    return;
  }
  saved.forEach((s) => {
    const rm = el("button", { type: "button", class: "remove", "aria-label": `Remove ${s.name}` }, "Remove");
    rm.addEventListener("click", () => {
      localStorage.setItem(KEYS.saved, JSON.stringify(loadSaved().filter((x) => x.key !== s.key)));
      renderSaved();
    });
    root.append(
      el("div", { class: "saved-item" },
        s.imageUrl ? el("img", { src: s.imageUrl, alt: "", loading: "lazy", referrerpolicy: "no-referrer" }) : el("span", { class: "noimg" }),
        el("div", {},
          el("strong", {}, s.name),
          el("span", { class: "meta" }, s.bricklinkId || s.rebrickableId || ""),
          el("span", { class: "links" }, ...linkList(catalogLinks(s))),
        ),
        rm,
      ),
    );
  });
}
renderSaved();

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
