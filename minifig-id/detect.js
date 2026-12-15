// Finding the minifigures (and loose parts) in a photo, in the browser, with no
// network and no key. It works best on a fairly plain background: a table, a
// sheet of paper, a baseplate.
//
// 1. Shrink the photo to about 320 px and learn the background's colours from
//    a band around its edges (a few colour clusters, so wood grain, gradients
//    and shadows still count as background).
// 2. Mark each pixel that is far from every background colour, pick the
//    cut-off from the photo itself (Otsu), and tidy the mask.
// 3. Each connected patch is a candidate. Patches stacked on top of each other
//    (hair floating above a head, say) are joined.
// 4. A patch much wider than a minifigure is split where the figures touch:
//    at deep dips in how much of each column is foreground. A loose torso,
//    wider than tall but with no dip, stays whole. A piece about twice as wide
//    as the other figures (two figures overlapping) is divided evenly.

const WORK = 320; // working size, in pixels along the longer side
const BAND = 0.5; // share of a patch's height, from the top, searched for gaps between figures

/**
 * Boxes around the figures and parts in a prepared photo (see sources.js),
 * in the photo's own pixels, left to right, top to bottom.
 * Returns [] when it finds fewer than two things: then the whole photo is
 * searched, as before.
 */
export function findObjects(photo) {
  const src = photo.full || null;
  if (!src) return [];
  const k = Math.min(1, WORK / Math.max(src.width, src.height));
  const w = Math.max(8, Math.round(src.width * k));
  const h = Math.max(8, Math.round(src.height * k));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  ctx.drawImage(src, 0, 0, w, h);
  const { data } = ctx.getImageData(0, 0, w, h);

  const boxes = detect(data, w, h);
  const scale = photo.width / w;
  return boxes.map((b) => ({
    x0: Math.max(0, Math.round(b.x0 * scale)),
    y0: Math.max(0, Math.round(b.y0 * scale)),
    x1: Math.min(photo.width, Math.round(b.x1 * scale)),
    y1: Math.min(photo.height, Math.round(b.y1 * scale)),
  }));
}

/** The detection itself, on RGBA pixels. Exported for testing. */
export function detect(data, w, h, debug = null) {
  const n = w * h;
  const lab = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const [L, A, B] = toLab(data[i * 4], data[i * 4 + 1], data[i * 4 + 2]);
    lab[i * 3] = L;
    lab[i * 3 + 1] = A;
    lab[i * 3 + 2] = B;
  }

  // 1. Background colours from a band around the edge.
  const band = Math.max(2, Math.round(Math.min(w, h) * 0.04));
  const edge = [];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (x < band || y < band || x >= w - band || y >= h - band) edge.push(y * w + x);
    }
  }
  const centers = kmeans(lab, edge, 5);

  // 2. Distance from the nearest background colour; Otsu picks the cut-off.
  const dist = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let best = Infinity;
    for (const c of centers) {
      // Lightness counts for less, so uneven light stays background, and a
      // shadow (darker, same colour as the table) counts for less still.
      const dA = lab[i * 3 + 1] - c[1];
      const dB = lab[i * 3 + 2] - c[2];
      const shade = lab[i * 3] < c[0] && dA * dA + dB * dB < 64 ? 0.3 : 0.75;
      const dL = (lab[i * 3] - c[0]) * shade;
      const d = dL * dL + dA * dA + dB * dB;
      if (d < best) best = d;
    }
    dist[i] = Math.sqrt(best);
  }
  // Smooth a little so grain and JPEG noise don't speckle the mask.
  const smooth = blur(dist, w, h);

  // Edges count too: a white figure on white paper still has clear outlines.
  const lum = new Float32Array(n);
  for (let i = 0; i < n; i++) lum[i] = lab[i * 3];
  const soft = blur(lum, w, h);
  const grad = new Float32Array(n);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      const gx = soft[i + 1] - soft[i - 1] + (soft[i + 1 - w] - soft[i - 1 - w] + soft[i + 1 + w] - soft[i - 1 + w]) / 2;
      const gy = soft[i + w] - soft[i - w] + (soft[i + w - 1] - soft[i - w - 1] + soft[i + w + 1] - soft[i - w + 1]) / 2;
      // colour edges as well as lightness edges
      const ca = lab[(i + 1) * 3 + 1] - lab[(i - 1) * 3 + 1], cb = lab[(i + 1) * 3 + 2] - lab[(i - 1) * 3 + 2];
      const da = lab[(i + w) * 3 + 1] - lab[(i - w) * 3 + 1], db = lab[(i + w) * 3 + 2] - lab[(i - w) * 3 + 2];
      grad[i] = Math.sqrt(gx * gx + gy * gy + 0.5 * (ca * ca + cb * cb + da * da + db * db));
    }
  }

  // Cut-offs from the background itself: foreground is what differs from the
  // background by more than the background differs from itself.
  const bandOf = (arr) => edge.map((i) => arr[i]).sort((p, q) => p - q);
  const pct = (sorted, q) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * q))];
  const cutColour = Math.max(10, pct(bandOf(smooth), 0.97) * 1.3, Math.min(otsu(smooth), 22));
  const cutEdge = Math.max(6, pct(bandOf(grad), 0.985) * 1.6);
  let mask = new Uint8Array(n);
  for (let i = 0; i < n; i++) mask[i] = smooth[i] > cutColour || grad[i] > cutEdge ? 1 : 0;
  mask = open(mask, w, h, 1);
  mask = close(mask, w, h, 2);
  mask = fillHoles(mask, w, h);

  // 3. Connected patches.
  const minArea = n * 0.004;
  let blobs = components(mask, w, h).filter((b) => b.area >= minArea);
  blobs = joinStacked(blobs, h);

  // 4. Split patches wider than a figure where figures touch.
  let out = [];
  for (const b of blobs) out.push(...split(b, mask, w));
  out = divideWide(out);

  // Tidy: drop slivers, pad a little, order left-to-right in rows.
  const pad = (b) => {
    const px = (b.x1 - b.x0) * 0.04;
    const py = (b.y1 - b.y0) * 0.03;
    return { x0: Math.max(0, b.x0 - px), y0: Math.max(0, b.y0 - py), x1: Math.min(w, b.x1 + px), y1: Math.min(h, b.y1 + py) };
  };
  const boxes = out
    .filter((b) => b.x1 - b.x0 >= w * 0.03 && b.y1 - b.y0 >= h * 0.05)
    .filter((b) => (b.x1 - b.x0) * (b.y1 - b.y0) < n * 0.85) // the whole photo is not an object
    .map(pad);
  boxes.sort((a, b) => (Math.abs(a.y0 - b.y0) < h * 0.2 ? a.x0 - b.x0 : a.y0 - b.y0));
  // Specks that together cover hardly any of the photo are details of one
  // close-up object, not a group.
  const covered = boxes.reduce((sum, b) => sum + (b.x1 - b.x0) * (b.y1 - b.y0), 0);
  if (covered < n * 0.04) return [];
  if (debug) debug.blobs = blobs.map(({ x0, y0, x1, y1 }) => ({ x0, y0, x1, y1 }));
  if (debug) debug.mask = mask;
  return boxes.length >= 2 ? boxes : [];
}

function toLab(r, g, b) {
  const lin = (v) => {
    v /= 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  const R = lin(r), G = lin(g), B = lin(b);
  const f = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const X = f((R * 0.4124 + G * 0.3576 + B * 0.1805) / 0.95047);
  const Y = f(R * 0.2126 + G * 0.7152 + B * 0.0722);
  const Z = f((R * 0.0193 + G * 0.1192 + B * 0.9505) / 1.08883);
  return [116 * Y - 16, 500 * (X - Y), 200 * (Y - Z)];
}

function kmeans(lab, idx, k) {
  const pick = (i) => [lab[idx[i] * 3], lab[idx[i] * 3 + 1], lab[idx[i] * 3 + 2]];
  const centers = [];
  for (let c = 0; c < k; c++) centers.push(pick(Math.floor(((c + 0.5) / k) * idx.length)));
  for (let iter = 0; iter < 8; iter++) {
    const sum = centers.map(() => [0, 0, 0, 0]);
    for (const p of idx) {
      let best = 0, bd = Infinity;
      for (let c = 0; c < k; c++) {
        const d = (lab[p * 3] - centers[c][0]) ** 2 + (lab[p * 3 + 1] - centers[c][1]) ** 2 + (lab[p * 3 + 2] - centers[c][2]) ** 2;
        if (d < bd) { bd = d; best = c; }
      }
      const s = sum[best];
      s[0] += lab[p * 3]; s[1] += lab[p * 3 + 1]; s[2] += lab[p * 3 + 2]; s[3]++;
    }
    sum.forEach((s, c) => { if (s[3]) centers[c] = [s[0] / s[3], s[1] / s[3], s[2] / s[3]]; });
  }
  // Keep only colours that really are common around the edge: a figure that
  // touches the edge shouldn't teach us that its colours are background.
  const counts = centers.map(() => 0);
  for (const p of idx) {
    let best = 0, bd = Infinity;
    for (let c = 0; c < k; c++) {
      const d = (lab[p * 3] - centers[c][0]) ** 2 + (lab[p * 3 + 1] - centers[c][1]) ** 2 + (lab[p * 3 + 2] - centers[c][2]) ** 2;
      if (d < bd) { bd = d; best = c; }
    }
    counts[best]++;
  }
  return centers.filter((_, c) => counts[c] >= idx.length * 0.06);
}

function blur(src, w, h) {
  const tmp = new Float32Array(src.length);
  const out = new Float32Array(src.length);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      tmp[i] = (src[i - (x > 0 ? 1 : 0)] + src[i] * 2 + src[i + (x < w - 1 ? 1 : 0)]) / 4;
    }
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      out[i] = (tmp[i - (y > 0 ? w : 0)] + tmp[i] * 2 + tmp[i + (y < h - 1 ? w : 0)]) / 4;
    }
  }
  return out;
}

function otsu(values) {
  let max = 0;
  for (const v of values) if (v > max) max = v;
  if (!max) return 0;
  const bins = 128;
  const hist = new Float64Array(bins);
  for (const v of values) hist[Math.min(bins - 1, Math.floor((v / max) * bins))]++;
  const total = values.length;
  let sum = 0;
  for (let i = 0; i < bins; i++) sum += i * hist[i];
  let sumB = 0, wB = 0, best = 0, at = 0;
  for (let i = 0; i < bins; i++) {
    wB += hist[i];
    if (!wB) continue;
    const wF = total - wB;
    if (!wF) break;
    sumB += i * hist[i];
    const mB = sumB / wB;
    const mF = (sum - sumB) / wF;
    const between = wB * wF * (mB - mF) ** 2;
    if (between > best) { best = between; at = i; }
  }
  return ((at + 0.5) / bins) * max;
}

function morph(mask, w, h, r, keepIfAny) {
  const out = new Uint8Array(mask.length);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let any = false, all = true;
      for (let dy = -r; dy <= r; dy++) {
        const yy = y + dy;
        if (yy < 0 || yy >= h) { all = false; continue; }
        for (let dx = -r; dx <= r; dx++) {
          const xx = x + dx;
          if (xx < 0 || xx >= w) { all = false; continue; }
          if (mask[yy * w + xx]) any = true;
          else all = false;
        }
      }
      out[y * w + x] = keepIfAny ? (any ? 1 : 0) : all ? 1 : 0;
    }
  }
  return out;
}
const open = (m, w, h, r) => morph(morph(m, w, h, r, false), w, h, r, true);
const close = (m, w, h, r) => morph(morph(m, w, h, r, true), w, h, r, false);

/** Fill enclosed background inside shapes: anything the outside can't reach is foreground. */
function fillHoles(mask, w, h) {
  const seen = new Uint8Array(mask.length);
  const stack = [];
  const push = (i) => {
    if (!mask[i] && !seen[i]) { seen[i] = 1; stack.push(i); }
  };
  for (let x = 0; x < w; x++) { push(x); push((h - 1) * w + x); }
  for (let y = 0; y < h; y++) { push(y * w); push(y * w + w - 1); }
  while (stack.length) {
    const i = stack.pop();
    const x = i % w;
    if (x > 0) push(i - 1);
    if (x < w - 1) push(i + 1);
    if (i >= w) push(i - w);
    if (i < mask.length - w) push(i + w);
  }
  const out = new Uint8Array(mask.length);
  for (let i = 0; i < mask.length; i++) out[i] = mask[i] || !seen[i] ? 1 : 0;
  return out;
}

function components(mask, w, h) {
  const label = new Int32Array(mask.length);
  const blobs = [];
  const stack = [];
  for (let start = 0; start < mask.length; start++) {
    if (!mask[start] || label[start]) continue;
    const id = blobs.length + 1;
    const b = { id, x0: w, y0: h, x1: 0, y1: 0, area: 0, pixels: [] };
    label[start] = id;
    stack.push(start);
    while (stack.length) {
      const i = stack.pop();
      const x = i % w;
      const y = (i - x) / w;
      b.area++;
      b.pixels.push(i);
      if (x < b.x0) b.x0 = x;
      if (y < b.y0) b.y0 = y;
      if (x + 1 > b.x1) b.x1 = x + 1;
      if (y + 1 > b.y1) b.y1 = y + 1;
      if (x > 0 && mask[i - 1] && !label[i - 1]) { label[i - 1] = id; stack.push(i - 1); }
      if (x < w - 1 && mask[i + 1] && !label[i + 1]) { label[i + 1] = id; stack.push(i + 1); }
      if (y > 0 && mask[i - w] && !label[i - w]) { label[i - w] = id; stack.push(i - w); }
      if (y < h - 1 && mask[i + w] && !label[i + w]) { label[i + w] = id; stack.push(i + w); }
    }
    blobs.push(b);
  }
  return blobs;
}

/** Join patches that sit one above the other with a small gap (hair above a head). */
function joinStacked(blobs, h) {
  let changed = true;
  while (changed) {
    changed = false;
    outer: for (let i = 0; i < blobs.length; i++) {
      for (let j = i + 1; j < blobs.length; j++) {
        const a = blobs[i], b = blobs[j];
        const overlapX = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0);
        const narrow = Math.min(a.x1 - a.x0, b.x1 - b.x0);
        const gapY = Math.max(a.y0, b.y0) - Math.min(a.y1, b.y1);
        const contained = a.x0 <= b.x0 && a.x1 >= b.x1 && a.y0 <= b.y0 && a.y1 >= b.y1;
        // A small piece above, below or overlapping a bigger one belongs to it:
        // dark legs on a dark table leave the feet on their own, white bunny
        // ears on white paper float free of the head.
        const [big, small] = a.area >= b.area ? [a, b] : [b, a];
        const piece = small.area < big.area * 0.3 && overlapX > -(big.x1 - big.x0) * 0.1 && gapY < (big.y1 - big.y0) * 0.6;
        if (contained || piece || (overlapX > narrow * 0.5 && gapY < h * 0.04)) {
          blobs[i] = {
            x0: Math.min(a.x0, b.x0), y0: Math.min(a.y0, b.y0), x1: Math.max(a.x1, b.x1), y1: Math.max(a.y1, b.y1),
            area: a.area + b.area, pixels: a.pixels.concat(b.pixels),
          };
          blobs.splice(j, 1);
          changed = true;
          break outer;
        }
      }
    }
  }
  return blobs;
}

/**
 * Figures standing partly in front of each other leave no gap to cut at. When
 * a box is at least about twice as wide as the other figures in the photo,
 * divide it evenly. A box on its own (a loose torso, a lying figure) is kept.
 */
function divideWide(boxes) {
  const figures = boxes.filter((b) => b.y1 - b.y0 >= (b.x1 - b.x0) * 1.2);
  if (!figures.length) return boxes;
  const widths = figures.map((b) => b.x1 - b.x0).sort((p, q) => p - q);
  const heights = figures.map((b) => b.y1 - b.y0).sort((p, q) => p - q);
  const mw = widths[Math.floor(widths.length / 2)];
  const mh = heights[Math.floor(heights.length / 2)];
  const out = [];
  for (const b of boxes) {
    const bw = b.x1 - b.x0;
    const bh = b.y1 - b.y0;
    const count = Math.round(bw / mw);
    if (count >= 2 && bw >= mw * 1.75 && bh >= mh * 0.75 && bh < bw * 1.05) {
      for (let k = 0; k < count; k++) out.push({ x0: b.x0 + (bw * k) / count, x1: b.x0 + (bw * (k + 1)) / count, y0: b.y0, y1: b.y1 });
    } else {
      out.push(b);
    }
  }
  return out;
}

/**
 * Split a patch into side-by-side figures at deep dips in its column profile
 * (in its upper part). A loose torso or a lying figure has no such dip, so it
 * stays whole.
 */
function split(b, mask, w) {
  const bw = b.x1 - b.x0;
  const bh = b.y1 - b.y0;
  if (bw < bh * 0.95) return [b];
  // Look for the gaps in the upper part, where heads and shoulders stand apart;
  // feet, bases and shadows often join figures along the bottom.
  const cols = new Float32Array(bw);
  const yTop = b.y0 + bh * BAND;
  for (const i of b.pixels) if (i / w < yTop) cols[(i % w) - b.x0]++;
  // Smooth the profile.
  const prof = cols.map((_, x) => {
    let s = 0, c = 0;
    for (let d = -2; d <= 2; d++) if (cols[x + d] !== undefined) { s += cols[x + d]; c++; }
    return s / c;
  });
  const peak = Math.max(...prof);
  // Candidate cuts: local minima well below the peaks on both sides.
  const cuts = [];
  const minPiece = bh * 0.3;
  for (let x = Math.round(minPiece); x < bw - minPiece; x++) {
    if (!(prof[x] <= prof[x - 1] && prof[x] <= prof[x + 1])) continue;
    const left = Math.max(...prof.slice(Math.max(0, x - bh * 0.5), x));
    const right = Math.max(...prof.slice(x + 1, Math.min(bw, x + bh * 0.5)));
    if (prof[x] < Math.min(left, right) * 0.5 && prof[x] < peak * 0.45) cuts.push({ x, depth: Math.min(left, right) - prof[x] });
  }
  // Keep the deepest cuts that leave every piece figure-shaped.
  cuts.sort((p, q) => q.depth - p.depth);
  const chosen = [];
  for (const c of cuts) {
    const xs = [...chosen, c.x].sort((p, q) => p - q);
    const edges = [0, ...xs, bw];
    const ok = edges.slice(1).every((e, i) => e - edges[i] >= minPiece);
    if (ok) chosen.push(c.x);
  }
  if (!chosen.length) return [b];
  chosen.sort((p, q) => p - q);
  const edges = [0, ...chosen, bw];
  const pieces = edges.slice(1).map((e, i) => ({ x0: b.x0 + edges[i], x1: b.x0 + e, y0: Infinity, y1: -Infinity, pixels: [] }));
  for (const i of b.pixels) {
    const x = i % w;
    const y = (i - x) / w;
    const p = pieces.find((q) => x >= q.x0 && x < q.x1);
    if (!p) continue;
    p.pixels.push(i);
    if (y < p.y0) p.y0 = y;
    if (y + 1 > p.y1) p.y1 = y + 1;
  }
  const real = pieces.filter((p) => p.pixels.length);
  // Side-by-side figures each stand nearly the patch's full height; a cut that
  // only separates, say, a bunny's ears is not between two figures.
  if (real.some((p) => p.y1 - p.y0 < bh * 0.6)) return [b];
  // Tighten each piece's sides to its own pixels.
  for (const p of real) {
    let x0 = Infinity, x1 = -Infinity;
    for (const i of p.pixels) {
      const x = i % w;
      if (x < x0) x0 = x;
      if (x + 1 > x1) x1 = x + 1;
    }
    p.x0 = x0;
    p.x1 = x1;
  }
  return real;
}
