// Body proportions of the signing avatar, shared by the renderer (avatar.js) and the sign
// solver (pose.js) so that "touch the chin" lands where the chin is actually drawn.
//
// Signer coordinates, in metres: +x is the signer's right (the dominant side), +y is up,
// +z is forward, toward the viewer. The renderer's world has the avatar facing the camera, so
// world x = -signer x.

// The head is a lathe (round in plan) squashed and sheared so the face sits forward and the
// chin juts a little: profile points are [radius, y]; depth and forward shift vary with height.
export const HEAD_PROFILE = [
  [0.0, 1.474], [0.028, 1.477], [0.046, 1.488], [0.06, 1.51], [0.071, 1.54], [0.079, 1.575],
  [0.084, 1.61], [0.085, 1.64], [0.081, 1.672], [0.07, 1.7], [0.05, 1.72], [0.025, 1.731], [0.0, 1.734],
];
export const HEAD_DEPTH = 1.17; // front-to-back vs side-to-side
// Forward shift of the head's cross-section at height y: the jaw sits forward of the neck.
export const headShift = (y) => 0.016 * Math.max(0, Math.min(1, (1.6 - y) / 0.09)) - 0.004;
export const NOSE = { c: [0, 1.588, 0.1], r: [0.014, 0.022, 0.018] };

// Smooth radius of the head at height y (Catmull-Rom through the profile).
export function headRadius(y) {
  const P = HEAD_PROFILE;
  if (y <= P[0][1] || y >= P[P.length - 1][1]) return 0;
  let i = 1;
  while (P[i][1] < y) i++;
  const p0 = P[Math.max(i - 2, 0)], p1 = P[i - 1], p2 = P[i], p3 = P[Math.min(i + 1, P.length - 1)];
  const t = (y - p1[1]) / (p2[1] - p1[1]);
  const t2 = t * t, t3 = t2 * t;
  return 0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3);
}

export const SHOULDER = [0.17, 1.405, -0.005]; // shoulder joint, right side
export const UPPER_ARM = 0.285;
export const FOREARM = 0.265;
export const HAND_SCALE = 1.12;

// Torso as a lathe profile: [radius, y], squashed front-to-back by TORSO_DEPTH.
export const TORSO = [
  [0.0, 0.5], [0.150, 0.5], [0.152, 0.92], [0.143, 1.04], [0.150, 1.16], [0.166, 1.28],
  [0.176, 1.355], [0.168, 1.405], [0.13, 1.44], [0.07, 1.458], [0.0, 1.462],
];
export const TORSO_DEPTH = 0.64;

// Front surface of the face at (x, y).
export function faceZ(x, y) {
  const r = headRadius(y);
  let z = r > Math.abs(x) ? headShift(y) + HEAD_DEPTH * Math.sqrt(r * r - x * x) : -1;
  const dx = (x - NOSE.c[0]) / NOSE.r[0], dy = (y - NOSE.c[1]) / NOSE.r[1];
  const s = 1 - dx * dx - dy * dy;
  if (s > 0) z = Math.max(z, NOSE.c[2] + NOSE.r[2] * Math.sqrt(s));
  return z;
}

// Front surface of the torso at height y.
export function torsoZ(y) {
  for (let i = 1; i < TORSO.length; i++) {
    const [r0, y0] = TORSO[i - 1];
    const [r1, y1] = TORSO[i];
    if (y >= y0 && y <= y1) return (r0 + ((y - y0) / (y1 - y0 || 1)) * (r1 - r0)) * TORSO_DEPTH;
  }
  return 0.1;
}

const face = (x, y, out = 0.004) => [x, y, faceZ(x, y) + out];

// Named places a sign can touch or start from. Entries with x > 0 are on the dominant side;
// each gets a mirrored twin with an "L" suffix (eye / eyeL).
const BASE = {
  forehead: face(0, 1.668),
  temple: [0.072, 1.655, 0.06],
  eye: face(0.033, 1.618, 0.012),
  nose: face(0, 1.588),
  mouth: face(0, 1.548),
  chin: face(0, 1.502),
  cheek: face(0.058, 1.565),
  ear: [0.092, 1.60, 0.01],
  neck: [0, 1.45, 0.055],
  shoulder: [0.15, 1.40, 0.07],
  chest: [0, 1.31, torsoZ(1.31) + 0.004],
  stomach: [0, 1.10, torsoZ(1.10) + 0.004],
  space: [0, 1.22, 0.30], // neutral signing space in front of the body
  spell: [0.15, 1.33, 0.27], // where fingerspelling happens
  thigh: [0.12, 0.90, 0.12],
};

export const LANDMARKS = { ...BASE };
for (const [name, p] of Object.entries(BASE)) {
  if (p[0] > 0) LANDMARKS[name + "L"] = [-p[0], p[1], p[2]];
}
