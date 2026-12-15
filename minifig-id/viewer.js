// The large picture of a search result: opens when a result's picture is
// tapped. Shows the biggest picture available, other views of a part, the
// user's own photo for comparison, and steps through the neighbouring results.
// Opening, the picture grows out of the result's thumbnail into the window (and
// shrinks back into it on closing) while the page behind fades.
import { largerImages, catalogLinks } from "./sources.js";

const $ = (sel) => document.querySelector(sel);
const dlg = $("#viewer");
const img = $("#vImg");
const panels = $("#vPanels");
let current = null; // the result's element (.match or .saved-item)
let token = 0; // ignores pictures that finish loading after moving on
let busy = false; // an opening or closing animation is running
const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const EASE = "cubic-bezier(.2,.8,.2,1)";

/** Remember what a result element shows, so the viewer can open it and its neighbours. */
export function attach(node, candidate, { photo = null, button } = {}) {
  node._viewer = { candidate, photo, button };
  button.addEventListener("click", () => open(node));
}

export function open(node, { dir = 0 } = {}) {
  if (busy) return;
  const opening = !dlg.open;
  current = node;
  panels.classList.remove("solo");
  const { candidate: c, photo } = node._viewer;
  const my = ++token;
  $("#vT").textContent = c.name;
  img.alt = c.name;
  img.src = c.imageUrl || "";
  $("#vSrc").textContent = "";
  $("#vMeta").textContent = [c.bricklinkId || c.rebrickableId, c.category].filter(Boolean).join(" · ");
  const links = $("#vLinks");
  links.replaceChildren(
    ...catalogLinks(c).map((l) => {
      const a = document.createElement("a");
      a.href = l.url;
      a.target = "_blank";
      a.rel = "noopener";
      a.textContent = l.hint ? `${l.label} (${l.hint})` : l.label;
      return a;
    }),
  );
  // Your photo beside the catalog picture, at the same size, for comparing.
  $("#vYours").hidden = !photo;
  if (photo) $("#vYoursImg").src = photo;
  panels.classList.toggle("compare", !!photo);
  dlg.classList.toggle("comparing", !!photo);
  $("#vTip").hidden = !photo;

  const { sources, views } = largerImages(c);
  showBest(sources, my);
  showViews(views, my);

  showAction(node, !!photo);

  const sibs = siblings();
  const i = sibs.indexOf(node);
  $("#vPrev").disabled = i <= 0;
  $("#vNext").disabled = i < 0 || i >= sibs.length - 1;
  $("#vCount").textContent = sibs.length > 1 ? `${i + 1} of ${sibs.length}` : "";
  if (opening) zoomIn(node);
  else if (dir && !calm()) img.animate([{ opacity: 0, transform: `translateX(${dir * 40}px)` }, { opacity: 1, transform: "none" }], { duration: 260, easing: EASE });
}

// ---------- choosing from the viewer ----------

/**
 * The result's own action, offered under the pictures: "This is it" for a match
 * from a photo search, "Add to collection" in name search. It presses the same
 * button on the result, so the collection and the result list update as usual.
 */
function resultAction(node) {
  const b = node.querySelector(".info > .pick, .info > .save");
  if (!b || b.textContent === "Undo") return null;
  return b;
}

function showAction(node, fromPhoto) {
  const b = resultAction(node);
  const pick = $("#vPick");
  $("#vAct").hidden = !b;
  if (!b) return;
  const isPick = b.classList.contains("pick");
  pick.textContent = isPick ? (fromPhoto ? "This is it — it matches my photo" : "This is it") : b.disabled ? "✓ In your collection" : "Add to collection";
  pick.disabled = !isPick && b.disabled;
  pick.classList.toggle("done", !isPick && b.disabled);
  $("#vPickNote").textContent = isPick && node.classList.contains("owned") ? "Already in your collection" : "";
}

$("#vPick").addEventListener("click", async () => {
  const node = current;
  const b = node && resultAction(node);
  if (!b) return;
  const key = node.dataset.key;
  const list = node.parentElement;
  const isPick = b.classList.contains("pick");
  b.click(); // the result list re-renders: find the result again by its key
  await new Promise((r) => requestAnimationFrame(r));
  const again = (list?.isConnected && list.querySelector(`[data-key="${CSS.escape(key)}"]`)) || document.querySelector(`.match.picked[data-key="${CSS.escape(key)}"]`);
  if (isPick || !again) {
    // Picked: the match list folds down to your pick. Close and show it there.
    current = again;
    await close();
    if (again) {
      again.scrollIntoView({ behavior: calm() ? "auto" : "smooth", block: "center" });
      again.classList.add("flash");
      setTimeout(() => again.classList.remove("flash"), 1700);
    }
    return;
  }
  current = again; // stay open; the button now says it's in the collection
  showAction(again, !!again._viewer?.photo);
  $("#vX").focus({ preventScroll: true });
});

// ---------- zoom animations ----------

/** Where an <img> with object-fit: contain actually draws its picture. */
function drawnRect(el) {
  const r = el.getBoundingClientRect();
  const w = el.naturalWidth;
  const h = el.naturalHeight;
  if (!w || !h || !r.width || !r.height) return r;
  const k = Math.min(r.width / w, r.height / h);
  return { left: r.left + (r.width - w * k) / 2, top: r.top + (r.height - h * k) / 2, width: w * k, height: h * k };
}

const onScreen = (r) => r.width > 0 && r.top + r.height > 0 && r.left + r.width > 0 && r.top < innerHeight && r.left < innerWidth;

/** A copy of a picture, fixed over the page, that flies between two places. */
function fly(src, from, to, { duration = 380, reverse = false } = {}) {
  const clone = document.createElement("img");
  clone.className = "vfly";
  clone.alt = "";
  clone.referrerPolicy = "no-referrer";
  clone.src = src;
  Object.assign(clone.style, { left: `${to.left}px`, top: `${to.top}px`, width: `${to.width}px`, height: `${to.height}px` });
  dlg.append(clone);
  const dx = from.left + from.width / 2 - (to.left + to.width / 2);
  const dy = from.top + from.height / 2 - (to.top + to.height / 2);
  const away = `translate(${dx}px, ${dy}px) scale(${from.width / to.width}, ${from.height / to.height})`;
  const frames = [{ transform: away, borderRadius: "10px" }, { transform: "none", borderRadius: "0" }];
  const anim = clone.animate(reverse ? frames.reverse() : frames, { duration, easing: EASE, fill: "forwards" });
  return { clone, done: anim.finished.catch(() => {}) };
}

function thumbOf(node) {
  return node?._viewer?.button?.querySelector("img") || null;
}

async function zoomIn(node) {
  const thumb = thumbOf(node);
  const from = thumb && thumb.complete && thumb.naturalWidth ? thumb.getBoundingClientRect() : null;
  dlg.classList.add("intro");
  dlg.showModal();
  if (calm() || !from || !onScreen(from)) {
    dlg.classList.remove("intro");
    return;
  }
  busy = true;
  try {
    await Promise.race([img.decode().catch(() => {}), new Promise((r) => setTimeout(r, 250))]);
    const to = drawnRect(img);
    const { clone, done } = fly(thumb.currentSrc || thumb.src, drawnRect(thumb), to);
    await done;
    dlg.classList.remove("intro"); // the window and the real picture fade in under the copy…
    await new Promise((r) => setTimeout(r, 180));
    clone.remove(); // …which then steps aside
  } finally {
    dlg.classList.remove("intro");
    busy = false;
  }
}

/** Close, shrinking the picture back into the result it came from. */
export async function close() {
  if (!dlg.open || busy) return;
  const node = current;
  const thumb = thumbOf(node);
  if (calm() || !thumb || !img.naturalWidth) return dlg.close();
  busy = true;
  try {
    node.scrollIntoView({ block: "nearest" }); // after stepping, its result may be off screen
    const target = thumb.getBoundingClientRect();
    const from = drawnRect(img);
    if (!onScreen(target) || !onScreen(from)) {
      dlg.classList.add("outro");
      await new Promise((r) => setTimeout(r, 220));
    } else {
      const { done } = fly(img.currentSrc || img.src, drawnRect(thumb), from, { duration: 320, reverse: true });
      dlg.classList.add("outro");
      await done;
    }
  } finally {
    dlg.close();
    dlg.classList.remove("outro");
    dlg.querySelectorAll(".vfly").forEach((n) => n.remove());
    busy = false;
  }
}

/** Load every source, keep showing the largest that has loaded so far. */
function showBest(sources, my) {
  let bestArea = 0;
  for (const url of new Set(sources.filter(Boolean))) {
    const probe = new Image();
    probe.referrerPolicy = "no-referrer";
    probe.onload = () => {
      const area = probe.naturalWidth * probe.naturalHeight;
      if (my !== token || area <= bestArea) return;
      bestArea = area;
      img.src = url;
      $("#vSrc").textContent = sourceName(url);
    };
    probe.src = url;
  }
}

function showViews(views, my) {
  const box = $("#vViews");
  box.replaceChildren();
  box.hidden = true;
  const loaded = [];
  views.forEach((url, n) => {
    const probe = new Image();
    probe.referrerPolicy = "no-referrer";
    probe.onload = () => {
      if (my !== token) return;
      loaded[n] = url;
      const urls = loaded.filter(Boolean);
      box.hidden = urls.length < 2;
      box.replaceChildren(
        ...urls.map((u, k) => {
          const b = document.createElement("button");
          b.type = "button";
          b.setAttribute("aria-label", `View ${k + 1}`);
          b.setAttribute("aria-pressed", String(img.src === u));
          const t = document.createElement("img");
          t.src = u;
          t.alt = "";
          t.referrerPolicy = "no-referrer";
          b.append(t);
          b.addEventListener("click", () => {
            img.src = u;
            box.querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
          });
          return b;
        }),
      );
    };
    probe.src = url;
  });
}

function sourceName(url) {
  const host = new URL(url).hostname;
  if (host.includes("brickset")) return "Brickset";
  if (host.includes("bricklink")) return "BrickLink";
  if (host.includes("rebrickable")) return "Rebrickable";
  if (url.includes("brickognize")) return "Brickognize";
  return "";
}

/** The results next to this one: same list, in page order. */
function siblings() {
  const list = current?.parentElement;
  return list ? [...list.children].filter((n) => n._viewer) : [];
}

function step(d) {
  const sibs = siblings();
  const next = sibs[sibs.indexOf(current) + d];
  if (next) open(next, { dir: d });
}

$("#vPrev").addEventListener("click", () => step(-1));
$("#vNext").addEventListener("click", () => step(1));
$("#vX").addEventListener("click", () => close());
dlg.addEventListener("click", (e) => {
  if (e.target === dlg) close(); // a tap on the backdrop
});
dlg.addEventListener("cancel", (e) => {
  e.preventDefault(); // Escape: close with the animation
  close();
});
// On the document, not the dialog: a button that just became disabled drops focus to the page.
document.addEventListener("keydown", (e) => {
  if (!dlg.open || e.target.closest?.("input, textarea")) return;
  if (e.key === "ArrowLeft") step(-1);
  if (e.key === "ArrowRight") step(1);
});
dlg.addEventListener("close", () => {
  token++;
  img.removeAttribute("src");
  current?.querySelector("button.thumb, button.zoom")?.focus();
});

// Swipe left or right on the pictures to move between results. A tap on one
// picture shows it on its own (bigger); another tap goes back to side by side.
let startX = null;
panels.addEventListener("pointerdown", (e) => (startX = e.clientX));
panels.addEventListener("pointerup", (e) => {
  if (startX == null) return;
  const dx = e.clientX - startX;
  startX = null;
  if (Math.abs(dx) > 50) return step(dx < 0 ? 1 : -1);
  if (Math.abs(dx) > 8 || !panels.classList.contains("compare")) return;
  const panel = e.target.closest(".vpanel");
  if (!panel) return;
  const solo = !panels.classList.contains("solo");
  // Let the tapped picture grow into the whole width (or shrink back).
  const pic = panel.querySelector("img");
  const before = drawnRect(pic);
  panels.classList.toggle("solo", solo);
  panels.querySelectorAll(".vpanel").forEach((p) => p.classList.toggle("focus", solo && p === panel));
  if (calm()) return;
  const after = drawnRect(pic);
  if (!after.width || !before.width) return;
  const mx = before.left + before.width / 2 - (after.left + after.width / 2);
  const my = before.top + before.height / 2 - (after.top + after.height / 2);
  pic.animate([{ transform: `translate(${mx}px, ${my}px) scale(${before.width / after.width})` }, { transform: "none" }], { duration: 300, easing: EASE });
});
