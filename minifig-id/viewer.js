// The large picture of a search result: opens when a result's picture is
// tapped. Shows the biggest picture available, other views of a part, the
// user's own photo for comparison, and steps through the neighbouring results.
import { largerImages, catalogLinks } from "./sources.js";

const $ = (sel) => document.querySelector(sel);
const dlg = $("#viewer");
const img = $("#vImg");
const panels = $("#vPanels");
let current = null; // the result's element (.match or .saved-item)
let token = 0; // ignores pictures that finish loading after moving on

/** Remember what a result element shows, so the viewer can open it and its neighbours. */
export function attach(node, candidate, { photo = null, button } = {}) {
  node._viewer = { candidate, photo };
  button.addEventListener("click", () => open(node));
}

export function open(node) {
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

  const sibs = siblings();
  const i = sibs.indexOf(node);
  $("#vPrev").disabled = i <= 0;
  $("#vNext").disabled = i < 0 || i >= sibs.length - 1;
  $("#vCount").textContent = sibs.length > 1 ? `${i + 1} of ${sibs.length}` : "";
  if (!dlg.open) dlg.showModal();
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
  if (next) open(next);
}

$("#vPrev").addEventListener("click", () => step(-1));
$("#vNext").addEventListener("click", () => step(1));
$("#vX").addEventListener("click", () => dlg.close());
dlg.addEventListener("click", (e) => {
  if (e.target === dlg) dlg.close(); // a tap on the backdrop
});
dlg.addEventListener("keydown", (e) => {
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
  panels.classList.toggle("solo", solo);
  panels.querySelectorAll(".vpanel").forEach((p) => p.classList.toggle("focus", solo && p === panel));
});
