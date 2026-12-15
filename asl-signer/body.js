// Body shape of the signing avatar, shared by the renderer (avatar.js) and the sign solver
// (pose.js) so that "touch the chin" lands where the chin is actually drawn.
//
// Signer coordinates, in metres: +x is the signer's right (the dominant side), +y is up,
// +z is forward, toward the viewer. The renderer's world has the avatar facing the camera, so
// world x = -signer x.
//
// Head, neck and torso are stacks of horizontal cross-sections. Each section is a
// superellipse: half-width w, depth df in front and db behind, centred s forward of the axis.
// A section at angle a (0 = straight ahead, positive toward +x) sits at
//   x = w * sgn(sin a) |sin a|^(2/n),  z = s + d * sgn(cos a) |cos a|^(2/n)
// with d = df, n = nf in front and d = db, n = 2 behind. Small bumps (eye sockets, cheekbones,
// chest) are added to the front surface by a displacement function.

export const SHOULDER = [0.158, 1.392, -0.004]; // shoulder joint, right side
export const UPPER_ARM = 0.278;
export const FOREARM = 0.252;
export const HAND_SCALE = 1.06;

// Catmull-Rom through rows of a table, column 0 being the key.
function tableLerp(T, key) {
  if (key <= T[0][0]) return T[0].slice(1);
  if (key >= T[T.length - 1][0]) return T[T.length - 1].slice(1);
  let i = 1;
  while (T[i][0] < key) i++;
  const p0 = T[Math.max(i - 2, 0)], p1 = T[i - 1], p2 = T[i], p3 = T[Math.min(i + 1, T.length - 1)];
  const t = (key - p1[0]) / (p2[0] - p1[0]);
  const t2 = t * t, t3 = t2 * t;
  return p1.slice(1).map((_, k) => {
    const a = p0[k + 1], b = p1[k + 1], c = p2[k + 1], d = p3[k + 1];
    return 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
  });
}

const gauss = (x, y, cx, cy, sx, sy) => Math.exp(-0.5 * (((x - cx) / sx) ** 2 + ((y - cy) / sy) ** 2));

// ---- Head ------------------------------------------------------------------------------------

// The head's tables below are in its own frame; the head is drawn HEAD_DY lower than that.
export const HEAD_DY = -0.016;

//  y       w      df     db     s
const HEAD_T = [
  [1.497, 0.004, 0.004, 0.004, 0.042],
  [1.503, 0.018, 0.016, 0.014, 0.042],
  [1.512, 0.034, 0.028, 0.03, 0.036],
  [1.526, 0.049, 0.041, 0.05, 0.027],
  [1.545, 0.061, 0.054, 0.068, 0.018],
  [1.568, 0.07, 0.067, 0.083, 0.01],
  [1.595, 0.075, 0.078, 0.093, 0.005],
  [1.622, 0.077, 0.085, 0.099, 0.002],
  [1.65, 0.076, 0.086, 0.103, 0.0],
  [1.675, 0.072, 0.08, 0.103, -0.002],
  [1.698, 0.062, 0.067, 0.094, -0.004],
  [1.714, 0.046, 0.049, 0.074, -0.005],
  [1.724, 0.025, 0.026, 0.042, -0.005],
  [1.7285, 0.004, 0.004, 0.006, -0.005],
];
export const HEAD_Y = [1.497, 1.7285];
export const HEAD_NF = 2.5; // flatter across the face than behind

export function headSection(y) {
  const [w, df, db, s] = tableLerp(HEAD_T, y);
  return { w, df, db, s, nf: HEAD_NF };
}

export const EYE = { x: 0.031, y: 1.616, r: 0.0118 };

// Sculpting on the front of the face: z offset at (x, y).
export function faceDisp(x, y) {
  const ax = Math.abs(x);
  return (
    -0.0075 * gauss(ax, y, EYE.x, EYE.y, 0.015, 0.0105) + // eye sockets
    0.0028 * gauss(ax, y, 0.029, 1.638, 0.02, 0.006) + // brow ridge
    0.0045 * gauss(ax, y, 0.05, 1.588, 0.014, 0.016) + // cheekbones
    0.0035 * gauss(x, y, 0, 1.552, 0.02, 0.011) + // mouth area
    0.0028 * gauss(x, y, 0, 1.512, 0.015, 0.01) + // chin
    -0.0022 * gauss(x, y, 0, 1.533, 0.016, 0.006) // crease under the lower lip
  );
}

// Front surface of the head at (x, y), without the nose.
export function headFront(x, y) {
  const { w, df, s, nf } = headSection(y);
  const u = Math.min(Math.abs(x) / w, 1);
  return s + df * Math.pow(1 - Math.pow(u, nf), 1 / nf) + faceDisp(x, y);
}

export const NOSE = { tip: [0, 1.583], bridgeTop: 1.62, tipR: 0.0086, out: 0.012 };

// Front of the face including the nose, for landmarks (body coordinates).
export function faceZ(x, yBody) {
  const y = yBody - HEAD_DY;
  let z = headFront(x, y);
  const n = 0.016 * gauss(x, y, 0, NOSE.tip[1] + 0.004, 0.01, 0.02);
  return z + n;
}

// ---- Neck ------------------------------------------------------------------------------------

//  y       w      df     db     s
const NECK_T = [
  [1.39, 0.054, 0.05, 0.054, -0.008],
  [1.43, 0.046, 0.044, 0.048, -0.004],
  [1.48, 0.043, 0.042, 0.046, 0.0],
  [1.54, 0.044, 0.042, 0.046, 0.004],
];
export const NECK_Y = [1.39, 1.54];
export const neckSection = (y) => {
  const [w, df, db, s] = tableLerp(NECK_T, y);
  return { w, df, db, s, nf: 2 };
};

// ---- Torso -----------------------------------------------------------------------------------

//  y       w      df     db     s
const TORSO_T = [
  [0.7, 0.168, 0.1, 0.1, 0.0],
  [0.84, 0.165, 0.098, 0.1, 0.0],
  [0.94, 0.148, 0.09, 0.094, 0.0],
  [1.03, 0.128, 0.082, 0.084, 0.0],
  [1.12, 0.134, 0.086, 0.086, 0.002],
  [1.21, 0.148, 0.094, 0.088, 0.004],
  [1.29, 0.155, 0.096, 0.088, 0.004],
  [1.345, 0.159, 0.09, 0.088, 0.0],
  [1.385, 0.156, 0.074, 0.082, -0.004],
  [1.41, 0.135, 0.06, 0.072, -0.006],
  [1.428, 0.098, 0.05, 0.058, -0.007],
  [1.44, 0.05, 0.043, 0.048, -0.008],
  [1.445, 0.004, 0.004, 0.004, -0.008],
];
export const TORSO_Y = [0.7, 1.445];
export const TORSO_NF = 2.6;

export function torsoSection(y) {
  const [w, df, db, s] = tableLerp(TORSO_T, y);
  return { w, df, db, s, nf: TORSO_NF };
}

// Bust and shoulder-blade shaping, added to the front surface.
export function chestDisp(x, y) {
  const ax = Math.abs(x);
  return 0.016 * gauss(ax, y, 0.066, 1.238, 0.042, 0.036) + 0.004 * gauss(ax, y, 0.06, 1.33, 0.05, 0.03);
}

export function torsoFront(x, y) {
  const { w, df, s, nf } = torsoSection(y);
  const u = Math.min(Math.abs(x) / w, 1);
  return s + df * Math.pow(1 - Math.pow(u, nf), 1 / nf) + chestDisp(x, y);
}

// Front of the torso at height y, the most forward point across the middle (for chest contacts).
export function torsoZ(y) {
  let z = -1;
  for (let x = -0.05; x <= 0.05; x += 0.01) z = Math.max(z, torsoFront(x, y));
  return z;
}

// ---- Landmarks ---------------------------------------------------------------------------------

// Face points are given in the head's own frame and returned in body coordinates.
const face = (x, y, out = 0.004) => [x, y + HEAD_DY, faceZ(x, y + HEAD_DY) + out];

// Named places a sign can touch or start from. Entries with x > 0 are on the dominant side;
// each gets a mirrored twin with an "L" suffix (eye / eyeL).
const BASE = {
  forehead: face(0, 1.668),
  temple: [0.068, 1.65 + HEAD_DY, 0.055],
  eye: face(EYE.x, EYE.y, 0.014),
  nose: face(0, 1.588),
  mouth: face(0, 1.551),
  chin: face(0, 1.511),
  cheek: face(0.054, 1.565),
  ear: [0.084, 1.6 + HEAD_DY, 0.01],
  neck: [0, 1.45, 0.045],
  shoulder: [0.14, 1.39, 0.065],
  chest: [0, 1.31, torsoZ(1.31) + 0.004],
  stomach: [0, 1.1, torsoZ(1.1) + 0.004],
  space: [0, 1.22, 0.3], // neutral signing space in front of the body
  spell: [0.145, 1.33, 0.27], // where fingerspelling happens
  thigh: [0.12, 0.9, 0.13],
};

export const LANDMARKS = { ...BASE };
for (const [name, p] of Object.entries(BASE)) {
  if (p[0] > 0) LANDMARKS[name + "L"] = [-p[0], p[1], p[2]];
}
