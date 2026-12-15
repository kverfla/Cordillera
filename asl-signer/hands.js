// The hand: its skeleton, the ASL handshapes, and forward kinematics.
//
// Hand-local frame of a RIGHT hand, in metres: origin at the wrist, +Y runs toward the
// fingertips, +Z comes out of the palm, +X points to the thumb side. A left hand is the same
// with x mirrored.
//
// A finger pose is [mcp, pip, dip, spread] in degrees: positive flexion curls toward the palm,
// positive spread fans toward the thumb. The thumb is placed by a target for its tip, either a
// point in the hand frame or a spot on one of the fingers, and reaches it by two-bone IK.

import { HAND_SCALE, HAND_SIZE } from "./body.js";

export const FINGERS = ["index", "middle", "ring", "pinky"];

const S = HAND_SCALE;
const sc = (v) => v.map((x) => x * S);

// Knuckles and bone lengths measured from the avatar model (models/signer.glb, as scaled in
// body.js, then by HAND_SIZE), so the drawn fingers end where these chains say they do.
const sz = (v) => v.map((x) => x * HAND_SIZE);
const BASE = {
  index: sz([0.025, 0.0985, 0.0045]),
  middle: sz([0.0, 0.0973, 0.0]),
  ring: sz([-0.0185, 0.0921, 0.0001]),
  pinky: sz([-0.0359, 0.0833, 0.0045]),
};
const LEN = {
  index: sz([0.0247, 0.0219, 0.0263]),
  middle: sz([0.0325, 0.0266, 0.026]),
  ring: sz([0.0285, 0.0237, 0.0257]),
  pinky: sz([0.0204, 0.015, 0.0191]),
};
export const FINGER_RADIUS = { index: 0.0079 * S, middle: 0.0081 * S, ring: 0.0077 * S, pinky: 0.0067 * S, thumb: 0.0092 * S };
export const THUMB_BASE = sz([0.0232, 0.035, 0.0035]); // base of the thumb's metacarpal
const THUMB_META = 0.0296 * HAND_SIZE; // to the thumb's knuckle
const THUMB_PHAL = 0.0611 * HAND_SIZE; // knuckle to tip
export const PALM = { c: sc([0, 0.046, 0]), size: sc([0.082, 0.086, 0.028]) };

// ---- Handshapes --------------------------------------------------------------------------

const E = [0, 0, 0]; // extended
const C = [88, 100, 62]; // curled into a fist
const BENT = [82, 4, 2]; // bent at the knuckle only (bent B)
const HOOK = [22, 92, 66]; // X: hooked
const CLAW = [22, 58, 38];
const CUP = [34, 40, 26]; // the C shape
const OH = [46, 58, 42]; // O
const FLATO = [66, 16, 6]; // flat O
const RELAX = [18, 24, 14];

const CLOSED = { index: 1, middle: 0, ring: -1, pinky: -3 };
const SPREAD = { index: 10, middle: 0, ring: -9, pinky: -19 };

// Thumb targets, right-hand frame, before scaling.
const T = {
  side: [0.042, 0.082, 0.026], // A: along the side of the index finger
  over: [-0.004, 0.073, 0.066], // S: across the front of the curled fingers
  across: [-0.004, 0.05, 0.026], // B: folded across the palm
  adj: [0.047, 0.07, 0.01], // open B: alongside the index finger
  out: [0.083, 0.088, 0.024], // 5, L, Y: out to the side
  tuck: [0.003, 0.05, 0.032], // E: tucked under the fingertips
  between: [0.019, 0.09, 0.05], // T: between index and middle
  n: [0.0, 0.068, 0.052], // N: between middle and ring
  m: [-0.018, 0.064, 0.05], // M: between ring and pinky
  g: [0.048, 0.104, 0.02], // G: parallel to the index finger
  c: [0.034, 0.055, 0.074], // C: opposite the curved fingers
  up: [0.03, 0.1, 0.02], // 10: thumb up
};

const shape = (fingers, spread, thumb) => {
  const f = {};
  FINGERS.forEach((n, i) => {
    const a = fingers[i];
    f[n] = [a[0], a[1], a[2], (a[3] ?? 0) + spread[n]];
  });
  return { f, t: thumb };
};
const touch = (to, at = "tip", off = [0, 0, 0]) => ({ to, at, off });

export const SHAPES = {
  A: shape([C, C, C, C], CLOSED, T.side),
  S: shape([C, C, C, C], CLOSED, T.over),
  B: shape([E, E, E, E], CLOSED, T.across),
  Bo: shape([E, E, E, E], CLOSED, T.adj), // open B / flat hand
  bentB: shape([BENT, BENT, BENT, BENT], CLOSED, T.adj),
  curvedB: shape([[30, 22, 10], [30, 22, 10], [30, 22, 10], [30, 22, 10]], CLOSED, T.adj),
  C: shape([CUP, CUP, CUP, CUP], CLOSED, T.c),
  D: shape([E, OH, OH, OH], CLOSED, touch("middle", "tip", [0.004, -0.004, 0.006])),
  E: shape([[26, 108, 72], [26, 108, 72], [26, 108, 72], [26, 108, 72]], CLOSED, T.tuck),
  F: shape([OH, E, E, E], SPREAD, touch("index", "tip", [0.006, -0.004, 0.006])),
  G: shape([[6, 0, 0], C, C, C], CLOSED, T.g),
  H: shape([E, E, C, C], { ...CLOSED, index: -1, middle: 1 }, T.over),
  I: shape([C, C, C, E], CLOSED, T.over),
  K: shape([E, [38, 0, 0, -4], C, C], CLOSED, touch("middle", "mid1", [0.01, 0, 0.004])),
  L: shape([E, C, C, C], CLOSED, T.out),
  M: shape([[72, 96, 40], [72, 96, 40], [72, 96, 40], C], CLOSED, T.m),
  N: shape([[72, 96, 40], [72, 96, 40], C, C], CLOSED, T.n),
  O: shape([OH, OH, OH, OH], CLOSED, touch("index", "tip", [0.004, -0.004, 0.006])),
  R: shape([[6, 0, 0, -9], [0, 0, 0, 8], C, C], CLOSED, T.over),
  T: shape([[70, 100, 50], C, C, C], CLOSED, T.between),
  U: shape([E, E, C, C], { ...CLOSED, index: -1, middle: 1 }, T.over),
  V: shape([E, E, C, C], { ...CLOSED, index: 9, middle: -7 }, T.over),
  W: shape([E, E, E, OH], { index: 10, middle: 0, ring: -9, pinky: -3 }, touch("pinky", "tip", [0.004, 0, 0.006])),
  X: shape([HOOK, C, C, C], CLOSED, T.over),
  Y: shape([C, C, C, E], { ...CLOSED, pinky: -22 }, T.out),
  1: shape([E, C, C, C], CLOSED, T.over),
  3: shape([E, E, C, C], { ...CLOSED, index: 9, middle: -7 }, T.out),
  4: shape([E, E, E, E], SPREAD, T.across),
  5: shape([E, E, E, E], SPREAD, T.out),
  7: shape([E, E, OH, E], SPREAD, touch("ring", "tip", [0.004, 0, 0.006])),
  8: shape([E, OH, E, E], SPREAD, touch("middle", "tip", [0.004, 0, 0.006])),
  10: shape([C, C, C, C], CLOSED, T.up),
  ILY: shape([E, C, C, E], { ...CLOSED, index: 6, pinky: -20 }, T.out),
  claw: shape([CLAW, CLAW, CLAW, CLAW], SPREAD, [0.07, 0.07, 0.045]),
  "5c": shape([[12, 26, 14], [12, 26, 14], [12, 26, 14], [12, 26, 14]], SPREAD, [0.08, 0.08, 0.03]),
  flatO: shape([FLATO, FLATO, FLATO, FLATO], CLOSED, touch("middle", "tip", [0.008, -0.006, 0.0])),
  open8: shape([E, [44, 6, 0], E, E], SPREAD, T.out),
  noOpen: shape([E, E, C, C], { ...CLOSED, index: -1, middle: 1 }, [0.07, 0.07, 0.05]),
  noClosed: shape([[40, 22, 10], [40, 22, 10], C, C], { ...CLOSED, index: -1, middle: 1 }, touch("index", "tip", [-0.006, -0.004, 0.008])),
  wiggle: shape([[24, 10, 4], [6, 0, 0], [26, 10, 4], [4, 0, 0]], SPREAD, T.out),
  relax: shape([RELAX, RELAX, RELAX, [22, 28, 16]], CLOSED, [0.04, 0.07, 0.03]),
};
SHAPES[0] = SHAPES.O;
SHAPES[2] = SHAPES.V;
SHAPES[6] = SHAPES.W;
SHAPES[9] = SHAPES.F;
SHAPES.P = SHAPES.K;
SHAPES.Q = SHAPES.G;
SHAPES.J = SHAPES.I;
SHAPES.Z = SHAPES[1];

// ---- Forward kinematics -------------------------------------------------------------------

const rad = (d) => (d * Math.PI) / 180;
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const norm = (a) => mul(a, 1 / (len(a) || 1));
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const v3 = { add, sub, mul, dot, len, norm, cross };

// Joint positions of one finger: [mcp, pip, dip, tip].
function fingerChain(name, [mcp, pip, dip, spread]) {
  const s = rad(spread);
  const d0 = [Math.sin(s), Math.cos(s), 0]; // fans in the palm plane
  const pts = [BASE[name]];
  let a = 0;
  [mcp, pip, dip].forEach((ang, i) => {
    a += rad(ang);
    const dir = add(mul(d0, Math.cos(a)), [0, 0, Math.sin(a)]);
    pts.push(add(pts[i], mul(dir, LEN[name][i])));
  });
  return pts;
}

function fingerPoints(f) {
  const out = { bend: {} };
  for (const n of FINGERS) {
    out[n] = fingerChain(n, f[n]);
    // Axis each finger bends about; a segment's nail side is cross(segment direction, axis).
    const s = rad(f[n][3]);
    out.bend[n] = [Math.cos(s), -Math.sin(s), 0];
  }
  return out;
}

// Where a thumb-target spec points, in the (scaled) hand frame.
function thumbTarget(t, pts) {
  if (Array.isArray(t)) return sc(t);
  const chain = pts[t.to];
  const p = t.at === "mid1" ? mul(add(chain[0], chain[1]), 0.5) : t.at === "pip" ? chain[1] : t.at === "dip" ? chain[2] : chain[3];
  return add(p, sc(t.off));
}

// A handshape name becomes numbers that interpolate: finger angles and the thumb-tip target.
export function resolveShape(name) {
  const s = SHAPES[name];
  if (!s) throw new Error(`Unknown handshape ${name}`);
  const f = {};
  for (const n of FINGERS) f[n] = s.f[n].slice();
  return { f, t: thumbTarget(s.t, fingerPoints(f)) };
}

export function lerpShape(a, b, u) {
  const f = {};
  for (const n of FINGERS) f[n] = a.f[n].map((x, i) => x + (b.f[n][i] - x) * u);
  return { f, t: a.t.map((x, i) => x + (b.t[i] - x) * u) };
}

// Thumb chain [base, knuckle, tip] reaching for the target with two-bone IK.
function thumbChain(target) {
  const b = THUMB_BASE;
  const toT = sub(target, b);
  const d = Math.min(Math.max(len(toT), 0.02), THUMB_META + THUMB_PHAL - 1e-4);
  const dir = norm(toT);
  const x = (THUMB_META * THUMB_META - THUMB_PHAL * THUMB_PHAL + d * d) / (2 * d);
  const h = Math.sqrt(Math.max(THUMB_META * THUMB_META - x * x, 0));
  let pole = [1, -0.35, 0.15];
  pole = norm(sub(pole, mul(dir, dot(pole, dir))));
  const knuckle = add(add(b, mul(dir, x)), mul(pole, h));
  const tip = add(knuckle, mul(norm(sub(target, knuckle)), THUMB_PHAL));
  return [b, knuckle, tip];
}

// Every joint of the hand in the hand frame (right-handed; callers mirror x for a left hand).
export function handPoints(pose) {
  const pts = fingerPoints(pose.f);
  pts.thumb = thumbChain(pose.t);
  return pts;
}

// Named contact spots on a hand, for placing a sign: "fingertips at the chin".
export function contactPoint(name, pts) {
  const m = pts.middle;
  switch (name) {
    case "palm": return [0, 0.046 * S, 0.016 * S];
    case "back": return [0, 0.046 * S, -0.016 * S];
    case "center": return [0, 0.046 * S, 0];
    case "wrist": return [0, 0.004, 0];
    case "wristback": return [0, 0.01, -0.016 * S];
    case "tips": return m[3];
    case "index": case "middle": case "ring": case "pinky": return pts[name][3];
    case "thumb": return pts.thumb[2];
    case "pip": return add(m[1], [0, 0, 0.008]);
    case "knuckles": return add(m[0], [0, 0.006, -0.01]);
    case "side": return [-0.04 * S, 0.06 * S, 0]; // little-finger edge of a flat hand
    case "pinkyfist": return add(pts.pinky[1], [-0.006, -0.004, 0]);
    case "imid": return add(mul(add(pts.index[1], pts.index[0]), 0.5), [0.008, 0, 0]);
    case "mmid": return add(mul(add(m[1], m[0]), 0.5), [-0.008, 0, 0]);
    default: throw new Error(`Unknown contact ${name}`);
  }
}
