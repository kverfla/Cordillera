// Turns sign descriptions into hand poses in the renderer's world, strings them into a
// timeline, and samples that timeline at any moment.
//
// A sign is a list of frames: { d, R, L, e }. d is seconds to reach the frame, R and L describe
// the dominant and the other hand, e:"lin" keeps the motion going through the frame (for
// circles and arcs) instead of easing into it. Within a sign a hand's description carries over
// from frame to frame, so later frames list only what changes. A hand description has:
//   hs     handshape name (hands.js)
//   at     a landmark (body.js), a point [x, y, z], or "L.palm"/"R.tips": a spot on the other hand
//   off    [x, y, z] metres added to "at"
//   touch  which spot of this hand goes to that point (hands.js contactPoint); default "center"
//   palm   way the palm faces; fing: way the fingers point. Words up down fwd back left right in
//          out (in = toward the body's midline), joined with "+", or a vector.
// Positions and directions are in signer coordinates (+x = the signer's right).

import { LANDMARKS } from "./body.js";
import { resolveShape, lerpShape, handPoints, contactPoint, v3 } from "./hands.js";

const DIRS = { up: [0, 1, 0], down: [0, -1, 0], fwd: [0, 0, 1], back: [0, 0, -1], right: [1, 0, 0], left: [-1, 0, 0] };

function dirVec(spec, hand) {
  if (Array.isArray(spec)) return v3.norm(spec);
  let v = [0, 0, 0];
  for (const w of spec.split("+")) {
    let d = DIRS[w];
    if (w === "in") d = hand === "R" ? DIRS.left : DIRS.right;
    if (w === "out") d = hand === "R" ? DIRS.right : DIRS.left;
    if (!d) throw new Error(`Unknown direction ${w}`);
    v = v3.add(v, d);
  }
  return v3.norm(v);
}

// ---- Rotations as 3x3 column matrices and quaternions [x, y, z, w] -----------------------

function basis(fing, palm) {
  const Y = v3.norm(fing);
  let Z = v3.sub(palm, v3.mul(Y, v3.dot(palm, Y)));
  if (v3.len(Z) < 1e-4) Z = Math.abs(Y[1]) < 0.9 ? [0, 1, 0] : [0, 0, 1];
  Z = v3.norm(Z);
  const X = v3.cross(Y, Z);
  return [X, Y, Z];
}

function matToQuat([X, Y, Z]) {
  const m00 = X[0], m10 = X[1], m20 = X[2], m01 = Y[0], m11 = Y[1], m21 = Y[2], m02 = Z[0], m12 = Z[1], m22 = Z[2];
  const tr = m00 + m11 + m22;
  let q;
  if (tr > 0) {
    const s = 0.5 / Math.sqrt(tr + 1);
    q = [(m21 - m12) * s, (m02 - m20) * s, (m10 - m01) * s, 0.25 / s];
  } else if (m00 > m11 && m00 > m22) {
    const s = 2 * Math.sqrt(1 + m00 - m11 - m22);
    q = [0.25 * s, (m01 + m10) / s, (m02 + m20) / s, (m21 - m12) / s];
  } else if (m11 > m22) {
    const s = 2 * Math.sqrt(1 + m11 - m00 - m22);
    q = [(m01 + m10) / s, 0.25 * s, (m12 + m21) / s, (m02 - m20) / s];
  } else {
    const s = 2 * Math.sqrt(1 + m22 - m00 - m11);
    q = [(m02 + m20) / s, (m12 + m21) / s, 0.25 * s, (m10 - m01) / s];
  }
  return q;
}

export function quatRotate(q, v) {
  const [x, y, z, w] = q;
  const ix = w * v[0] + y * v[2] - z * v[1];
  const iy = w * v[1] + z * v[0] - x * v[2];
  const iz = w * v[2] + x * v[1] - y * v[0];
  const iw = -x * v[0] - y * v[1] - z * v[2];
  return [ix * w + iw * -x + iy * -z - iz * -y, iy * w + iw * -y + iz * -x - ix * -z, iz * w + iw * -z + ix * -y - iy * -x];
}

function slerp(a, b, u) {
  let [bx, by, bz, bw] = b;
  let c = a[0] * bx + a[1] * by + a[2] * bz + a[3] * bw;
  if (c < 0) { c = -c; bx = -bx; by = -by; bz = -bz; bw = -bw; }
  let k0 = 1 - u, k1 = u;
  if (c < 0.9995) {
    const th = Math.acos(c), s = Math.sin(th);
    k0 = Math.sin((1 - u) * th) / s;
    k1 = Math.sin(u * th) / s;
  }
  const q = [a[0] * k0 + bx * k1, a[1] * k0 + by * k1, a[2] * k0 + bz * k1, a[3] * k0 + bw * k1];
  const n = Math.hypot(...q);
  return q.map((x) => x / n);
}

// ---- Resolving a hand description to a pose -----------------------------------------------

// A pose in world coordinates: the wrist position, the hand's rotation, and its shape.
// `side` is the physical hand ("R" or "L"); a left hand's local geometry is mirrored in x.
export function handWorldPoint(pose, local) {
  const p = pose.side === "L" ? [-local[0], local[1], local[2]] : local;
  return v3.add(pose.pos, quatRotate(pose.q, p));
}

export function poseContact(pose, name) {
  return handWorldPoint(pose, contactPoint(name, handPoints(pose.shape)));
}

// Standing at rest, before and after signing: arms hanging relaxed at the sides, palms toward
// the thighs, elbows a little bent.
const REST = {
  R: { hs: "relax", at: [0.205, 0.94, 0.035], palm: "in", fing: "down+fwd", touch: "wrist" },
  L: { hs: "relax", at: [-0.205, 0.94, 0.035], palm: "in", fing: "down+fwd", touch: "wrist" },
};

// Where the other hand waits while one hand signs: relaxed in front of the waist.
const READY = {
  R: { hs: "relax", at: [0.14, 1.02, 0.17], palm: "in", fing: "fwd+in+down", touch: "center" },
  L: { hs: "relax", at: [-0.14, 1.02, 0.17], palm: "in", fing: "fwd+in+down", touch: "center" },
};

// spec: authoring description for authoring hand `hand`; mirror: the signer is left-handed,
// so the authored dominant hand is the physical left one and the sign is mirrored.
function resolveHand(spec, hand, mirror, other) {
  const toWorld = (v) => [mirror ? v[0] : -v[0], v[1], v[2]];
  const side = mirror ? (hand === "R" ? "L" : "R") : hand;
  const shape = resolveShape(spec.hs);
  const fing = toWorld(dirVec(spec.fing, hand));
  const palm = toWorld(dirVec(spec.palm, hand));
  const q = matToQuat(basis(fing, palm));
  const off = toWorld(spec.off || [0, 0, 0]);
  let target;
  if (typeof spec.at === "string" && spec.at.includes(".")) {
    const [, spot] = spec.at.split(".");
    if (!other) throw new Error(`"${spec.at}" needs the other hand placed first`);
    target = v3.add(poseContact(other, spot), off);
  } else {
    const at = Array.isArray(spec.at) ? spec.at : LANDMARKS[spec.at];
    if (!at) throw new Error(`Unknown place ${spec.at}`);
    target = v3.add(toWorld(at), off);
  }
  // pivot: the contact spot in the hand frame, which the renderer keeps in place if it has to
  // ease a wrist that would bend further than a wrist can.
  const pose = { side, pos: [0, 0, 0], q, shape, pivot: contactPoint(spec.touch || "center", handPoints(shape)) };
  const c = poseContact(pose, spec.touch || "center"); // where that spot sits with the wrist at 0
  pose.pos = v3.sub(target, c);
  return pose;
}

// One sign (list of frames) to resolved keys: [{ d, e, R, L }] with physical-hand poses.
export function resolveSign(frames, mirror = false) {
  const usesL = frames.some((f) => f.L);
  let curR = null, curL = usesL ? null : READY.L;
  const keys = [];
  for (const f of frames) {
    if (f.R) curR = { ...curR, ...f.R };
    if (f.L) curL = { ...curL, ...f.L };
    const R = curR || READY.R;
    const L = curL || READY.L;
    // The hand that refers to the other goes second.
    const rRefs = typeof R.at === "string" && R.at.startsWith("L.");
    let pR, pL;
    if (rRefs) {
      pL = resolveHand(L, "L", mirror, null);
      pR = resolveHand(R, "R", mirror, pL);
    } else {
      pR = resolveHand(R, "R", mirror, null);
      pL = resolveHand(L, "L", mirror, pR);
    }
    const phys = mirror ? { R: pL, L: pR } : { R: pR, L: pL };
    keys.push({ d: f.d ?? 0.3, e: f.e || "io", ...phys });
  }
  return keys;
}

export function readyPose(mirror = false) {
  return resolveSign([{ R: READY.R, L: READY.L }], mirror)[0];
}

export function restPose(mirror = false) {
  return resolveSign([{ R: REST.R, L: REST.L }], mirror)[0];
}

const atRest = (p) => p.R.pos[1] < 1.0 && p.L.pos[1] < 1.0;

// ---- Timeline ----------------------------------------------------------------------------

// items: [{ frames, ... }]. Returns keys on an absolute clock and each item's time span.
export function buildTimeline(items, { speed = 1, mirror = false, from = null } = {}) {
  const keys = [];
  const spans = [];
  const start = from || restPose(mirror);
  let t = 0;
  // Coming up from the sides takes a moment longer than moving between signs.
  const firstLead = atRest(start) ? 0.3 : 0;
  keys.push({ t, R: start.R, L: start.L, e: "io", item: -1 });
  items.forEach((item, i) => {
    const sk = item.keys || resolveSign(item.frames, mirror);
    const t0 = t;
    sk.forEach((k, j) => {
      const d = j === 0 ? (item.lead ?? 0.34) + (i === 0 ? firstLead : 0) : k.d;
      t += d / speed;
      keys.push({ t, R: k.R, L: k.L, e: k.e, item: i, arc: j === 0 });
    });
    const last = keys[keys.length - 1];
    t += (item.hold ?? 0.1) / speed;
    keys.push({ ...last, t, e: "io", arc: false });
    spans.push({ item: i, t0, t1: t });
  });
  const end = restPose(mirror);
  t += 0.35 / speed;
  keys.push({ ...keys[keys.length - 1], t, item: -1, arc: false });
  t += 0.9;
  keys.push({ t, R: end.R, L: end.L, e: "io", item: -1, arc: true });
  return { keys, spans, duration: t };
}

// Minimum-jerk easing: the speed profile of a human reaching movement (smooth start, smooth
// stop, no sudden change of acceleration).
const minJerk = (u) => u * u * u * (10 + u * (-15 + 6 * u));
const clamp01 = (x) => Math.min(1, Math.max(0, x));

// A key keeps the hand moving through it when it lies inside a continuous path (e:"lin" on
// both sides, as in circles and arcs); every other key is a hold, reached at rest.
const flows = (k, j) => j > 0 && j < k.length - 1 && !k[j].arc && k[j].e === "lin" && k[j + 1].e === "lin";

// Velocity of a side's wrist at key j: zero at holds, Catmull-Rom through flowing keys.
function keyVelocity(k, j, side) {
  if (!flows(k, j)) return [0, 0, 0];
  const a = k[j - 1], b = k[j + 1];
  const dt = b.t - a.t || 1;
  return v3.mul(v3.sub(b[side].pos, a[side].pos), 1 / dt);
}

// Cubic Hermite from p0 (velocity v0) to p1 (velocity v1) over a span of `span` seconds.
function hermite(p0, v0, p1, v1, span, u) {
  const u2 = u * u, u3 = u2 * u;
  const h00 = 2 * u3 - 3 * u2 + 1, h10 = u3 - 2 * u2 + u, h01 = -2 * u3 + 3 * u2, h11 = u3 - u2;
  return p0.map((x, i) => h00 * x + h10 * span * v0[i] + h01 * p1[i] + h11 * span * v1[i]);
}

// Between two keys. `move` is a transition into a new sign: there the handshape is formed and
// the hand turned on the way, finishing before the hand arrives, as signers do.
function segmentPose(k, i, side, u) {
  const a = k[i - 1][side], b = k[i][side];
  const span = k[i].t - k[i - 1].t;
  const va = keyVelocity(k, i - 1, side), vb = keyVelocity(k, i, side);
  const still = !va.some((x) => x) && !vb.some((x) => x);
  const s = still ? minJerk(u) : u; // timing of the path
  let pos = still ? a.pos.map((x, j) => x + (b.pos[j] - x) * s) : hermite(a.pos, va, b.pos, vb, span, u);
  const move = k[i].arc;
  if (move) {
    // Swing forward on the way between signs so hands don't cut through the body.
    const dist = v3.len(v3.sub(b.pos, a.pos));
    const bulge = Math.min(dist * 0.35, 0.09) * 4 * s * (1 - s);
    pos = v3.add(pos, [0, 0, bulge]);
  }
  const turn = move ? minJerk(clamp01(u / 0.85)) : s;
  const form = move ? minJerk(clamp01((u - 0.05) / 0.7)) : s;
  const pivot = a.pivot.map((x, j) => x + (b.pivot[j] - x) * turn);
  return { side: a.side, pos, q: slerp(a.q, b.q, turn), shape: lerpShape(a.shape, b.shape, form), pivot };
}

export function sample(tl, t) {
  const k = tl.keys;
  if (t <= 0) return { R: k[0].R, L: k[0].L, item: -1 };
  for (let i = 1; i < k.length; i++) {
    if (t <= k[i].t) {
      const span = k[i].t - k[i - 1].t;
      const u = span > 0 ? (t - k[i - 1].t) / span : 1;
      return { R: segmentPose(k, i, "R", u), L: segmentPose(k, i, "L", u), item: k[i].item };
    }
  }
  const last = k[k.length - 1];
  return { R: last.R, L: last.L, item: -1 };
}
