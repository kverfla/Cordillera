// The sign dictionary: each sign as handshape, place, palm and finger direction, and movement.
// See pose.js for the frame format. Signs are written for a right-handed signer; pose.js
// mirrors them for a left-handed one.
//
// These are hand-animated approximations of citation forms, written from ASL dictionary
// descriptions. They have not been reviewed by a Deaf signer.

import { LANDMARKS } from "./body.js";

const rep = (n, frames) => Array.from({ length: n }, () => frames).flat();

// Offsets around a circle: plane "xy" faces the viewer, "yz" is side-on, "xz" is flat.
function circle(center, r, plane, { turns = 1, n = 8, start = 0, dir = 1 } = {}) {
  const out = [];
  for (let i = 0; i <= turns * n; i++) {
    const a = start + dir * (i / n) * Math.PI * 2;
    const c = Math.cos(a) * r, s = Math.sin(a) * r;
    const d = plane === "xy" ? [c, s, 0] : plane === "yz" ? [0, s, c] : [c, 0, s];
    out.push(center.map((x, k) => x + d[k]));
  }
  return out;
}

// Taps: move between two offsets n times, ending in contact.
const taps = (hand, away, at, n = 2, d = 0.15) => rep(n, [{ d, [hand]: { off: away } }, { d, [hand]: { off: at } }]);

// Two hands doing mirror-image things: give R's description, get L's by flipping x.
const mir = (r) => {
  const l = { ...r };
  if (r.off) l.off = [-r.off[0], r.off[1], r.off[2]];
  if (Array.isArray(r.at)) l.at = [-r.at[0], r.at[1], r.at[2]];
  else if (LANDMARKS[r.at + "L"]) l.at = r.at + "L";
  return l;
};
const both = (r, extra = {}) => ({ R: r, L: mir(r), ...extra });

const FLAT_L = { hs: "Bo", at: "space", off: [-0.03, -0.07, 0.0], palm: "up", fing: "fwd+in" }; // base hand, palm up
const FLAT_L_DOWN = { hs: "Bo", at: "space", off: [-0.05, -0.07, 0.0], palm: "down", fing: "in" };

export const SIGNS = {
  HELLO: {
    f: [
      { R: { hs: "B", at: "forehead", touch: "index", off: [0.05, 0.035, 0.018], palm: "fwd+out", fing: [-0.3, 1, 0.05] } },
      { d: 0.45, R: { off: [0.17, 0.0, 0.17], palm: "fwd", fing: [0.15, 1, 0] } },
    ],
  },
  GOODBYE: {
    f: [
      { R: { hs: "Bo", at: "space", off: [0.17, 0.2, -0.03], palm: "fwd", fing: "up" } },
      ...rep(2, [{ d: 0.16, R: { hs: "bentB" } }, { d: 0.16, R: { hs: "Bo" } }]),
    ],
  },
  "THANK-YOU": {
    f: [
      { R: { hs: "Bo", at: "chin", touch: "tips", off: [0, 0.006, 0.012], palm: "back", fing: [0, 1, -0.45] } },
      { d: 0.5, R: { off: [0.03, -0.11, 0.24], palm: "up+back", fing: "fwd+up" } },
    ],
  },
  PLEASE: {
    f: circle([0.02, -0.01, 0.004], 0.045, "xy", { turns: 2, start: Math.PI / 2 }).map((off, i) => ({
      d: i ? 0.085 : 0.3, e: "lin", R: { hs: "Bo", at: "chest", touch: "palm", off, palm: "back", fing: "up+in" },
    })),
  },
  SORRY: {
    f: circle([0.02, -0.01, 0.004], 0.042, "xy", { turns: 2, start: Math.PI / 2 }).map((off, i) => ({
      d: i ? 0.085 : 0.3, e: "lin", R: { hs: "A", at: "chest", touch: "pip", off, palm: "back", fing: "up+in" },
    })),
  },
  YES: {
    head: "nod",
    f: [
      { R: { hs: "S", at: "space", off: [0.08, 0.1, 0], palm: "fwd", fing: "up" } },
      ...rep(2, [{ d: 0.17, R: { palm: "down+fwd", fing: "fwd", off: [0.08, 0.07, 0.02] } }, { d: 0.17, R: { palm: "fwd", fing: "up", off: [0.08, 0.1, 0] } }]),
    ],
  },
  NO: {
    head: "shake",
    f: [
      { R: { hs: "noOpen", at: "space", off: [0.08, 0.1, 0], palm: "down+fwd", fing: "fwd+up" } },
      ...rep(2, [{ d: 0.16, R: { hs: "noClosed" } }, { d: 0.16, R: { hs: "noOpen" } }]),
      { d: 0.16, R: { hs: "noClosed" } },
    ],
  },
  ME: {
    f: [
      { R: { hs: "1", at: "chest", touch: "index", off: [0.02, 0.01, 0.07], palm: "in+down", fing: "back" } },
      { d: 0.22, R: { off: [0.02, 0.01, 0.006] } },
    ],
  },
  YOU: {
    f: [
      { R: { hs: "1", at: "space", off: [0.05, 0.06, -0.04], palm: "in+down", fing: "fwd" } },
      { d: 0.25, R: { off: [0.04, 0.06, 0.1] } },
    ],
  },
  MY: {
    f: [
      { R: { hs: "Bo", at: "chest", touch: "palm", off: [0.02, 0, 0.07], palm: "back", fing: "up+in" } },
      { d: 0.22, R: { off: [0.02, 0, 0.004] } },
    ],
  },
  YOUR: {
    f: [
      { R: { hs: "Bo", at: "space", off: [0.06, 0.07, -0.05], palm: "fwd", fing: "up" } },
      { d: 0.25, R: { off: [0.05, 0.07, 0.09] } },
    ],
  },
  HIS: {
    f: [
      { R: { hs: "Bo", at: "space", off: [0.12, 0.05, -0.03], palm: "fwd+out", fing: "up" } },
      { d: 0.25, R: { off: [0.18, 0.05, 0.07] } },
    ],
  },
  WE: {
    f: [
      { R: { hs: "1", at: "chest", touch: "index", off: [0.08, 0.04, 0.006], palm: "in", fing: "back+up" } },
      { d: 0.22, e: "lin", R: { off: [0.0, 0.07, 0.1], fing: "back" } },
      { d: 0.22, R: { off: [-0.08, 0.04, 0.006], fing: "back+in" } },
    ],
  },
  OUR: {
    f: [
      { R: { hs: "Bo", at: "chest", touch: "palm", off: [0.08, 0.02, 0.004], palm: "in+back", fing: "up" } },
      { d: 0.22, e: "lin", R: { off: [0.0, 0.05, 0.09], palm: "back" } },
      { d: 0.22, R: { off: [-0.07, 0.02, 0.004], palm: "back+out" } },
    ],
  },
  "HE/SHE": {
    f: [
      { R: { hs: "1", at: "space", off: [0.12, 0.05, -0.02], palm: "in+down", fing: "fwd+out" } },
      { d: 0.25, R: { off: [0.17, 0.05, 0.08] } },
    ],
  },
  THEY: {
    f: [
      { R: { hs: "1", at: "space", off: [0.03, 0.05, 0.08], palm: "in+down", fing: "fwd" } },
      { d: 0.4, R: { off: [0.22, 0.05, 0.04], fing: "fwd+out" } },
    ],
  },
  THERE: {
    f: [
      { R: { hs: "1", at: "space", off: [0.14, 0.1, -0.02], palm: "in+down", fing: "fwd+out+up" } },
      { d: 0.28, R: { off: [0.2, 0.12, 0.1] } },
    ],
  },
  HERE: {
    f: circle([0, -0.05, 0.02], 0.04, "xz", { turns: 1, n: 8 }).map((o, i) => ({
      d: i ? 0.08 : 0.3, e: "lin",
      R: { hs: "Bo", at: "space", off: [0.11 + o[0], o[1], o[2]], palm: "up", fing: "fwd" },
      L: { hs: "Bo", at: "space", off: [-0.11 - o[0], o[1], o[2]], palm: "up", fing: "fwd" },
    })),
  },
  NAME: {
    f: [
      {
        L: { hs: "H", at: "space", off: [-0.06, 0.0, 0.0], palm: "back", fing: "in+fwd" },
        R: { hs: "H", at: "L.imid", touch: "mmid", off: [0.0, 0.06, 0.016], palm: "back", fing: "in+fwd" },
      },
      ...taps("R", [0.0, 0.05, 0.016], [0.0, 0.018, 0.016], 2, 0.14),
    ],
  },
  WHAT: {
    f: [
      both({ hs: "5", at: "space", off: [0.12, -0.05, 0.0], palm: "up", fing: "fwd+out" }),
      ...rep(2, [
        { d: 0.14, R: { off: [0.15, -0.05, 0.0] }, L: { off: [-0.15, -0.05, 0.0] } },
        { d: 0.14, R: { off: [0.11, -0.05, 0.0] }, L: { off: [-0.11, -0.05, 0.0] } },
      ]),
    ],
  },
  WHERE: {
    f: [
      { R: { hs: "1", at: "space", off: [0.1, 0.13, 0], palm: "fwd", fing: "up" } },
      ...rep(2, [{ d: 0.13, R: { off: [0.135, 0.13, 0], fing: "up+out" } }, { d: 0.13, R: { off: [0.07, 0.13, 0], fing: "up+in" } }]),
    ],
  },
  WHO: {
    f: circle([0, 0, 0.065], 0.018, "xy", { turns: 2, n: 6 }).map((off, i) => ({
      d: i ? 0.07 : 0.3, e: "lin", R: { hs: "1", at: "mouth", touch: "index", off, palm: "back+in", fing: "up" },
    })),
  },
  WHY: {
    f: [
      { R: { hs: "Bo", at: "forehead", touch: "tips", off: [0.03, 0.0, 0.006], palm: "back", fing: "up+back" } },
      { d: 0.45, R: { hs: "Y", touch: "center", off: [0.07, -0.1, 0.15], palm: "back", fing: "up" } },
    ],
  },
  HOW: {
    f: [
      both({ hs: "curvedB", at: "space", touch: "back", off: [0.012, 0.04, 0.0], palm: "out", fing: "down" }),
      { d: 0.45, ...both({ off: [0.05, 0.03, 0.06], palm: "up+out", fing: "fwd" }) },
    ],
  },
  WHEN: {
    f: [
      {
        L: { hs: "1", at: "space", off: [-0.03, 0.04, 0.0], palm: "in", fing: "up" },
        R: { hs: "1", at: "L.index", touch: "index", off: [0.04, 0.07, 0.0], palm: "down+in", fing: "in+fwd" },
      },
      ...circle([0, 0.07, 0], 0.04, "xz", { turns: 1, n: 8 }).map((off) => ({ d: 0.07, e: "lin", R: { off } })),
      { d: 0.2, R: { off: [0, 0.008, 0] } },
    ],
  },
  WHICH: {
    f: [
      both({ hs: "A", at: "space", off: [0.1, 0.0, 0.0], palm: "in", fing: "fwd" }),
      ...rep(2, [
        { d: 0.18, R: { off: [0.1, 0.05, 0] }, L: { off: [-0.1, -0.05, 0] } },
        { d: 0.18, R: { off: [0.1, -0.05, 0] }, L: { off: [-0.1, 0.05, 0] } },
      ]),
    ],
  },
  GOOD: {
    f: [
      { L: FLAT_L, R: { hs: "Bo", at: "chin", touch: "tips", off: [0, 0.004, 0.012], palm: "back", fing: [0, 1, -0.45] } },
      { d: 0.5, R: { at: "L.palm", touch: "back", off: [0, 0.012, 0.01], palm: "up", fing: "fwd+in" } },
    ],
  },
  BAD: {
    f: [
      { R: { hs: "Bo", at: "chin", touch: "tips", off: [0, 0.004, 0.012], palm: "back", fing: [0, 1, -0.45] } },
      { d: 0.45, R: { off: [0.07, -0.2, 0.24], palm: "down", fing: "fwd" } },
    ],
  },
  FINE: {
    f: [
      { R: { hs: "5", at: "chest", touch: "thumb", off: [0, 0.03, 0.06], palm: "in", fing: "up" } },
      ...taps("R", [0, 0.03, 0.05], [0, 0.03, 0.006], 2, 0.15),
    ],
  },
  LOVE: {
    f: [
      {
        R: { hs: "S", at: "chest", touch: "pip", off: [-0.05, 0.02, 0.07], palm: "back", fing: "up+in" },
        L: { hs: "S", at: "chest", touch: "pip", off: [0.05, 0.02, 0.04], palm: "back", fing: "up+in" },
      },
      { d: 0.35, R: { off: [-0.05, 0.02, 0.035] }, L: { off: [0.05, 0.02, 0.004] } },
    ],
  },
  ILY: {
    f: [
      { R: { hs: "ILY", at: "space", off: [0.1, 0.12, -0.04], palm: "fwd", fing: "up" } },
      { d: 0.4, R: { off: [0.1, 0.13, 0.06] } },
    ],
  },
  LIKE: {
    f: [
      { R: { hs: "open8", at: "chest", touch: "middle", off: [0.01, 0, 0.006], palm: "back", fing: "up+in" } },
      { d: 0.45, R: { hs: "8", off: [0.03, 0, 0.15] } },
    ],
  },
  WANT: {
    f: [
      both({ hs: "5c", at: "space", off: [0.12, -0.05, 0.08], palm: "up", fing: "fwd" }),
      { d: 0.45, ...both({ hs: "claw", off: [0.12, -0.03, -0.07] }) },
    ],
  },
  NEED: {
    f: [
      { R: { hs: "X", at: "space", off: [0.09, 0.08, 0], palm: "down", fing: "fwd" } },
      ...rep(2, [{ d: 0.15, R: { off: [0.09, 0.02, 0.01], fing: "fwd+down" } }, { d: 0.15, R: { off: [0.09, 0.08, 0], fing: "fwd" } }]),
    ],
  },
  HELP: {
    f: [
      { L: FLAT_L, R: { hs: "A", at: "L.palm", touch: "pinkyfist", off: [0, 0.006, 0], palm: "in", fing: "fwd" } },
      { d: 0.45, L: { off: [-0.03, 0.05, 0.02] } },
    ],
  },
  EAT: {
    f: [
      { R: { hs: "flatO", at: "mouth", touch: "tips", off: [0, 0, 0.05], palm: "back", fing: "up" } },
      ...taps("R", [0, 0, 0.05], [0, 0, 0.008], 2, 0.16),
    ],
  },
  DRINK: {
    f: [
      { R: { hs: "C", at: "chin", touch: "thumb", off: [0, -0.01, 0.03], palm: "in", fing: "up" } },
      { d: 0.45, R: { off: [0, 0.0, 0.04], fing: [0, 1, -0.5] } },
    ],
  },
  WATER: {
    f: [
      { R: { hs: "W", at: "chin", touch: "index", off: [0.005, 0, 0.04], palm: "in", fing: "up" } },
      ...taps("R", [0.005, 0, 0.04], [0.005, 0, 0.006], 2, 0.14),
    ],
  },
  MORE: {
    f: [
      both({ hs: "flatO", at: "space", touch: "tips", off: [0.06, 0.03, 0], palm: "in", fing: "up" }),
      ...rep(2, [{ d: 0.16, ...both({ off: [0.012, 0.03, 0] }) }, { d: 0.15, ...both({ off: [0.06, 0.03, 0] }) }]),
      { d: 0.16, ...both({ off: [0.012, 0.03, 0] }) },
    ],
  },
  FINISH: {
    f: [
      both({ hs: "5", at: "space", off: [0.11, 0.06, -0.05], palm: "back", fing: "up" }),
      { d: 0.35, ...both({ off: [0.17, 0.02, 0.03], palm: "fwd+out", fing: "up+out" }) },
    ],
  },
  NICE: {
    f: [
      { L: { ...FLAT_L, fing: "fwd" }, R: { hs: "Bo", at: "L.palm", touch: "palm", off: [0, 0.012, -0.05], palm: "down", fing: "fwd+in" } },
      { d: 0.45, R: { off: [0, 0.012, 0.08] } },
    ],
  },
  MEET: {
    f: [
      both({ hs: "1", at: "space", off: [0.18, 0.04, 0], palm: "in", fing: "up" }),
      { d: 0.45, ...both({ off: [0.055, 0.04, 0] }) },
    ],
  },
  HAPPY: {
    f: [
      { R: { hs: "Bo", at: "chest", touch: "palm", off: [0.01, -0.06, 0.004], palm: "back", fing: "in+up" } },
      ...rep(2, [
        { d: 0.2, R: { off: [0.01, 0.04, 0.004] } },
        { d: 0.12, e: "lin", R: { off: [0.01, -0.01, 0.06] } },
        { d: 0.12, R: { off: [0.01, -0.06, 0.004] } },
      ]),
    ],
  },
  SAD: {
    f: [
      { R: { hs: "5", at: "eye", off: [0.01, -0.035, 0.12], palm: "back", fing: "up" }, L: { hs: "5", at: "eyeL", off: [-0.01, -0.035, 0.12], palm: "back", fing: "up" } },
      { d: 0.6, R: { off: [0.01, -0.17, 0.13] }, L: { off: [-0.01, -0.17, 0.13] } },
    ],
  },
  GO: {
    f: [
      both({ hs: "1", at: "space", off: [0.1, 0.1, -0.07], palm: "fwd", fing: "up" }),
      { d: 0.42, ...both({ off: [0.11, 0.04, 0.14], palm: "down", fing: "fwd" }) },
    ],
  },
  COME: {
    f: [
      both({ hs: "1", at: "space", off: [0.1, 0.03, 0.14], palm: "up", fing: "fwd" }),
      { d: 0.42, ...both({ off: [0.09, 0.08, -0.06], palm: "back", fing: "up" }) },
    ],
  },
  HOME: {
    f: [
      { R: { hs: "flatO", at: "mouth", touch: "tips", off: [0.03, 0, 0.004], palm: "back", fing: "up+in" } },
      { d: 0.2, R: { off: [0.03, 0, 0.04] } },
      { d: 0.25, R: { at: "cheek", off: [0, 0.0, 0.004] } },
    ],
  },
  HOUSE: {
    f: [
      both({ hs: "Bo", at: "space", touch: "tips", off: [0.01, 0.2, 0], palm: "down+in", fing: "up+in" }),
      { d: 0.35, ...both({ off: [0.13, 0.1, 0] }) },
      { d: 0.35, ...both({ touch: "center", off: [0.13, -0.08, 0], palm: "in", fing: "up" }) },
    ],
  },
  WORK: {
    f: [
      { L: { hs: "S", at: "space", off: [-0.07, -0.07, 0], palm: "down", fing: "fwd+in" }, R: { hs: "S", at: "L.wristback", touch: "pip", off: [0, 0.05, 0], palm: "down", fing: "fwd+in" } },
      ...taps("R", [0, 0.05, 0], [0, 0.008, 0], 2, 0.15),
    ],
  },
  SCHOOL: {
    f: [
      { L: FLAT_L, R: { hs: "Bo", at: "L.palm", touch: "palm", off: [0, 0.07, 0], palm: "down", fing: "in" } },
      ...taps("R", [0, 0.07, 0], [0, 0.01, 0], 2, 0.14),
    ],
  },
  FRIEND: {
    f: [
      {
        R: { hs: "X", at: "space", touch: "index", off: [0.005, 0.04, 0], palm: "down", fing: "in" },
        L: { hs: "X", at: "space", touch: "index", off: [-0.005, 0.015, 0], palm: "up", fing: "in" },
      },
      { d: 0.3, R: { off: [0.03, 0.03, 0.04] }, L: { off: [-0.03, 0.03, -0.02] } },
      {
        d: 0.3,
        R: { off: [0.005, 0.015, 0], palm: "up" },
        L: { off: [-0.005, 0.04, 0], palm: "down" },
      },
    ],
  },
  FAMILY: {
    f: [
      both({ hs: "F", at: "space", touch: "index", off: [0.02, 0.05, 0.0], palm: "fwd", fing: "up" }),
      { d: 0.26, e: "lin", ...both({ off: [0.14, 0.05, 0.07], palm: "fwd+out" }) },
      { d: 0.26, ...both({ touch: "pinky", off: [0.015, 0.05, 0.15], palm: "back", fing: "up" }) },
    ],
  },
  MOTHER: {
    f: [
      { R: { hs: "5", at: "chin", touch: "thumb", off: [0, 0, 0.04], palm: "in", fing: "up" } },
      ...taps("R", [0, 0, 0.04], [0, 0, 0.006], 2, 0.14),
    ],
  },
  FATHER: {
    f: [
      { R: { hs: "5", at: "forehead", touch: "thumb", off: [0, 0, 0.04], palm: "in", fing: "up" } },
      ...taps("R", [0, 0, 0.04], [0, 0, 0.006], 2, 0.14),
    ],
  },
  NOW: {
    f: [
      both({ hs: "Y", at: "space", off: [0.11, 0.04, 0], palm: "up", fing: "fwd" }),
      { d: 0.28, ...both({ off: [0.11, -0.04, 0] }) },
    ],
  },
  TOMORROW: {
    f: [
      { R: { hs: "A", at: "cheek", touch: "thumb", off: [0, -0.012, 0.004], palm: "in", fing: "fwd" } },
      { d: 0.42, R: { off: [0.03, -0.01, 0.13], fing: "fwd+in" } },
    ],
  },
  YESTERDAY: {
    f: [
      { R: { hs: "A", at: "cheek", touch: "thumb", off: [-0.01, -0.035, 0.004], palm: "in", fing: "fwd" } },
      { d: 0.42, R: { off: [0.03, 0.005, -0.03], fing: "fwd+up" } },
    ],
  },
  DAY: {
    f: [
      { L: { hs: "Bo", at: "space", off: [-0.04, -0.12, 0], palm: "down", fing: "in" }, R: { hs: "1", at: "space", off: [0.13, 0.17, 0], palm: "in", fing: "up" } },
      { d: 0.55, R: { off: [-0.04, -0.01, 0.02], fing: "in+up" } },
    ],
  },
  NIGHT: {
    f: [
      { L: { hs: "Bo", at: "space", off: [-0.04, -0.1, 0], palm: "down", fing: "in" }, R: { hs: "bentB", at: "space", off: [0.08, 0.0, 0], palm: "down+in", fing: "in+fwd" } },
      { d: 0.4, R: { off: [0.06, -0.05, 0.01], palm: "back+down", fing: "in+down" } },
    ],
  },
  MORNING: {
    f: [
      { L: { hs: "Bo", at: "space", off: [-0.03, -0.1, -0.04], palm: "down", fing: "in" }, R: { hs: "Bo", at: "space", off: [0.12, -0.06, 0.04], palm: "up", fing: "fwd+in" } },
      { d: 0.55, R: { off: [0.12, 0.12, 0.02], palm: "back", fing: "up" } },
    ],
  },
  TIME: {
    f: [
      { L: { hs: "S", at: "space", off: [-0.06, -0.07, 0], palm: "down", fing: "in+fwd" }, R: { hs: "X", at: "L.wristback", touch: "index", off: [0, 0.04, 0], palm: "down", fing: "in" } },
      ...taps("R", [0, 0.04, 0], [0, 0.006, 0], 2, 0.14),
    ],
  },
  LATER: {
    f: [
      { L: { hs: "Bo", at: "space", off: [-0.05, 0.02, 0], palm: "in", fing: "up" }, R: { hs: "L", at: "L.palm", touch: "thumb", off: [0.005, 0, 0], palm: "fwd", fing: "up" } },
      { d: 0.42, R: { fing: "fwd+in", palm: "in+down" } },
    ],
  },
  AGAIN: {
    f: [
      { L: FLAT_L, R: { hs: "bentB", at: "L.palm", off: [0.07, 0.1, 0.0], palm: "up", fing: "fwd+in" } },
      { d: 0.42, R: { touch: "tips", off: [0, 0.006, 0], palm: "in+down", fing: "down" } },
    ],
  },
  UNDERSTAND: {
    f: [
      { R: { hs: "S", at: "forehead", off: [0.05, -0.05, 0.06], palm: "back", fing: "up" } },
      { d: 0.12 },
      { d: 0.2, R: { hs: "1" } },
    ],
  },
  KNOW: {
    f: [
      { R: { hs: "Bo", at: "forehead", touch: "tips", off: [0.045, -0.005, 0.04], palm: "back+in", fing: "up+in" } },
      ...taps("R", [0.045, -0.005, 0.04], [0.045, -0.005, 0.006], 2, 0.14),
    ],
  },
  "DONT-KNOW": {
    head: "shake",
    f: [
      { R: { hs: "Bo", at: "forehead", touch: "tips", off: [0.045, -0.005, 0.006], palm: "back+in", fing: "up+in" } },
      { d: 0.42, R: { off: [0.15, -0.02, 0.13], palm: "fwd", fing: "up+out" } },
    ],
  },
  THINK: {
    f: [
      { R: { hs: "1", at: "forehead", touch: "index", off: [0.04, 0, 0.05], palm: "back+in", fing: "up+in" } },
      { d: 0.25, R: { off: [0.04, 0, 0.006] } },
    ],
  },
  SEE: {
    f: [
      { R: { hs: "V", at: "eye", touch: "tips", off: [-0.018, -0.005, 0.04], palm: "back", fing: "up" } },
      { d: 0.42, R: { off: [0.0, -0.04, 0.2], palm: "down+back", fing: "fwd+up" } },
    ],
  },
  LOOK: {
    f: [
      { R: { hs: "V", at: "eye", off: [0.0, -0.08, 0.1], palm: "down", fing: "fwd" } },
      { d: 0.4, R: { off: [0.0, -0.09, 0.22] } },
    ],
  },
  LEARN: {
    f: [
      { L: FLAT_L, R: { hs: "5c", at: "L.palm", touch: "tips", off: [0, 0.02, 0], palm: "back", fing: "down" } },
      { d: 0.22, R: { hs: "flatO", off: [0, 0.01, 0] } },
      { d: 0.42, R: { at: "forehead", touch: "tips", off: [0.03, 0, 0.006], palm: "back", fing: "up" } },
    ],
  },
  SIGN: {
    f: circle([0, 0, 0], 0.045, "yz", { turns: 2, n: 8 }).map((o, i) => ({
      d: i ? 0.08 : 0.3, e: "lin",
      R: { hs: "1", at: "space", off: [0.06, 0.06 + o[1], o[2]], palm: "down+fwd", fing: "in" },
      L: { hs: "1", at: "space", off: [-0.06, 0.06 - o[1], -o[2]], palm: "down+fwd", fing: "in" },
    })),
  },
  DEAF: {
    f: [
      { R: { hs: "1", at: "cheek", touch: "index", off: [0.015, 0.02, 0.0], palm: "back+in", fing: "up+back" } },
      { d: 0.35, R: { at: "mouth", off: [0.03, -0.01, 0.006] } },
    ],
  },
  HEARING: {
    f: circle([0, 0, 0.05], 0.02, "yz", { turns: 2, n: 6 }).map((off, i) => ({
      d: i ? 0.07 : 0.3, e: "lin", R: { hs: "1", at: "mouth", touch: "index", off, palm: "down", fing: "in" },
    })),
  },
  BATHROOM: {
    f: [
      { R: { hs: "T", at: "space", off: [0.1, 0.07, 0], palm: "fwd", fing: "up" } },
      ...rep(2, [{ d: 0.13, R: { off: [0.135, 0.07, 0] } }, { d: 0.13, R: { off: [0.075, 0.07, 0] } }]),
    ],
  },
  STOP: {
    f: [
      { L: FLAT_L, R: { hs: "Bo", at: "L.palm", touch: "side", off: [0, 0.13, 0], palm: "in", fing: "fwd" } },
      { d: 0.25, R: { off: [0, 0.008, 0] } },
    ],
  },
  WAIT: {
    f: [
      {
        R: { hs: "5", at: "space", off: [0.11, -0.04, 0.08], palm: "up", fing: "fwd+in" },
        L: { hs: "5", at: "space", off: [-0.09, -0.06, -0.02], palm: "up", fing: "fwd+in" },
      },
      ...rep(3, [{ d: 0.13, R: { hs: "wiggle" }, L: { hs: "wiggle" } }, { d: 0.13, R: { hs: "5" }, L: { hs: "5" } }]),
    ],
  },
  SLOW: {
    f: [
      { L: FLAT_L_DOWN, R: { hs: "Bo", at: "L.back", touch: "palm", off: [-0.05, 0.012, 0], palm: "down", fing: "in+fwd" } },
      { d: 0.6, R: { off: [0.07, 0.016, 0] } },
    ],
  },
  HUNGRY: {
    f: [
      { R: { hs: "C", at: "chest", touch: "tips", off: [0.0, 0.04, 0.03], palm: "back", fing: "in" } },
      { d: 0.5, R: { at: "stomach", off: [0.0, 0.04, 0.03] } },
    ],
  },
  THIRSTY: {
    f: [
      { R: { hs: "1", at: "neck", touch: "index", off: [0, 0.035, 0.016], palm: "fwd", fing: [0, 1, -0.5] } },
      { d: 0.45, R: { off: [0, -0.03, 0.02] } },
    ],
  },
  TIRED: {
    f: [
      both({ hs: "bentB", at: "chest", touch: "tips", off: [0.08, 0.02, 0.006], palm: "back", fing: "up" }),
      { d: 0.5, ...both({ off: [0.09, -0.01, 0.006], fing: "out+down" }) },
    ],
  },
  SICK: {
    f: [
      {
        R: { hs: "open8", at: "forehead", touch: "middle", off: [0.03, 0, 0.04], palm: "back", fing: "up+in" },
        L: { hs: "open8", at: "stomach", touch: "middle", off: [-0.02, 0.02, 0.04], palm: "back", fing: "up+in" },
      },
      { d: 0.35, R: { off: [0.03, 0, 0.006] }, L: { off: [-0.02, 0.02, 0.006] } },
    ],
  },
  HOT: {
    f: [
      { R: { hs: "claw", at: "mouth", touch: "tips", off: [0, 0, 0.03], palm: "back", fing: "up" } },
      // Twist the claw away from the mouth and drop it, as if throwing off something hot.
      { d: 0.42, R: { off: [0.11, -0.19, 0.13], palm: "down+out", fing: "fwd" } },
    ],
  },
  COLD: {
    f: [
      both({ hs: "S", at: "space", off: [0.11, 0.09, -0.08], palm: "in", fing: "up" }),
      ...rep(3, [{ d: 0.08, ...both({ off: [0.125, 0.09, -0.08] }) }, { d: 0.08, ...both({ off: [0.1, 0.09, -0.08] }) }]),
    ],
  },
  DOG: {
    f: [
      { R: { hs: "Bo", at: "thigh", touch: "palm", off: [0.02, 0.06, 0.04], palm: "in", fing: "down" } },
      ...taps("R", [0.02, 0.06, 0.04], [0.02, 0.02, 0.0], 2, 0.15),
    ],
  },
  CAT: {
    f: [
      { R: { hs: "F", at: "cheek", touch: "index", off: [-0.01, -0.015, 0.012], palm: "fwd", fing: [0.8, 1, 0.5] } },
      ...rep(2, [{ d: 0.22, R: { off: [0.07, -0.015, 0.03] } }, { d: 0.18, R: { off: [-0.02, -0.015, 0.006] } }]),
    ],
  },
  BOOK: {
    f: [
      both({ hs: "Bo", at: "space", touch: "palm", off: [0.004, 0.0, 0.0], palm: "in", fing: "fwd" }),
      { d: 0.45, ...both({ touch: "back", off: [0.05, -0.03, 0.0], palm: "up+in", fing: "fwd" }) },
    ],
  },
  MONEY: {
    f: [
      { L: FLAT_L, R: { hs: "flatO", at: "L.palm", touch: "tips", off: [0, 0.05, 0], palm: "in+fwd", fing: "down" } },
      ...taps("R", [0, 0.05, 0], [0, 0.006, 0], 2, 0.14),
    ],
  },
  WELCOME: {
    f: [
      { R: { hs: "Bo", at: "space", off: [0.2, 0.02, 0.1], palm: "up", fing: "fwd+out" } },
      { d: 0.55, R: { off: [0.04, -0.08, 0.02], fing: "fwd+in" } },
    ],
  },
  PLAY: {
    f: [
      both({ hs: "Y", at: "space", off: [0.11, 0.03, 0], palm: "back", fing: "up+in" }),
      ...rep(2, [{ d: 0.14, ...both({ palm: "back+out" }) }, { d: 0.14, ...both({ palm: "back+in" }) }]),
    ],
  },
  BEAUTIFUL: {
    f: [
      ...circle([0, 0.02, 0], 0.075, "xy", { turns: 1, n: 8, start: -Math.PI / 2 }).map((o, i) => ({
        d: i ? 0.08 : 0.3, e: "lin", R: { hs: "5", at: "nose", off: [o[0], o[1], 0.11], palm: "back", fing: "up" },
      })),
      { d: 0.25, R: { hs: "flatO", at: "chin", touch: "tips", off: [0, -0.01, 0.05], fing: "up+back" } },
    ],
  },
  CAN: {
    f: [
      both({ hs: "S", at: "space", off: [0.1, 0.08, 0], palm: "down", fing: "fwd" }),
      { d: 0.28, ...both({ off: [0.1, -0.03, 0] }) },
    ],
  },
  CANT: {
    head: "shake",
    f: [
      { L: { hs: "1", at: "space", off: [-0.04, -0.02, 0.0], palm: "down", fing: "fwd+in" }, R: { hs: "1", at: "space", off: [0.02, 0.1, 0.06], palm: "down", fing: "fwd+in" } },
      { d: 0.3, R: { off: [0.0, -0.07, 0.07] } },
    ],
  },
  NOT: {
    head: "shake",
    f: [
      { R: { hs: "A", at: "chin", touch: "thumb", off: [0, -0.012, 0.02], palm: "in", fing: [0, 1, 0.35] } },
      { d: 0.35, R: { off: [0.02, -0.05, 0.16], fing: "fwd+up" } },
    ],
  },
  WILL: {
    f: [
      { R: { hs: "Bo", at: "cheek", off: [0.05, -0.05, 0.02], palm: "in", fing: "up" } },
      { d: 0.42, R: { off: [0.06, -0.05, 0.17], fing: "up+fwd" } },
    ],
  },
  HAVE: {
    f: [
      both({ hs: "bentB", at: "chest", touch: "tips", off: [0.07, 0.0, 0.07], palm: "back", fing: "up" }),
      { d: 0.32, ...both({ off: [0.07, 0.0, 0.006] }) },
    ],
  },
  FEEL: {
    f: [
      { R: { hs: "open8", at: "chest", touch: "middle", off: [0.01, -0.05, 0.006], palm: "back", fing: "up+in" } },
      { d: 0.42, R: { off: [0.01, 0.04, 0.006] } },
    ],
  },
  "EXCUSE-ME": {
    f: [
      { L: FLAT_L, R: { hs: "bentB", at: "L.palm", touch: "tips", off: [0, 0.008, -0.03], palm: "down", fing: "fwd+in" } },
      ...rep(2, [{ d: 0.16, R: { off: [0, 0.03, 0.05] } }, { d: 0.16, R: { off: [0, 0.008, -0.03] } }]),
    ],
  },
  MAYBE: {
    f: [
      both({ hs: "Bo", at: "space", off: [0.12, 0, 0.0], palm: "up", fing: "fwd" }),
      ...rep(2, [
        { d: 0.2, R: { off: [0.12, 0.05, 0] }, L: { off: [-0.12, -0.05, 0] } },
        { d: 0.2, R: { off: [0.12, -0.05, 0] }, L: { off: [-0.12, 0.05, 0] } },
      ]),
    ],
  },
  BUT: {
    f: [
      {
        R: { hs: "1", at: "space", off: [-0.02, 0.06, 0.02], palm: "fwd", fing: "up" },
        L: { hs: "1", at: "space", off: [0.02, 0.06, 0.0], palm: "fwd", fing: "up" },
      },
      { d: 0.35, R: { off: [0.13, 0.06, 0.02] }, L: { off: [-0.13, 0.06, 0.0] } },
    ],
  },
  WITH: {
    f: [
      both({ hs: "A", at: "space", off: [0.14, 0.02, 0], palm: "in", fing: "fwd" }),
      { d: 0.35, ...both({ touch: "pip", off: [0.004, 0.02, 0] }) },
    ],
  },
  FOR: {
    f: [
      { R: { hs: "1", at: "forehead", touch: "index", off: [0.04, 0, 0.006], palm: "down", fing: "back+in" } },
      { d: 0.42, R: { off: [0.06, 0.0, 0.12], palm: "down", fing: "fwd" } },
    ],
  },
  GET: {
    f: [
      { R: { hs: "5c", at: "space", off: [0.04, 0.08, 0.08], palm: "in", fing: "fwd" }, L: { hs: "5c", at: "space", off: [-0.04, 0.0, 0.08], palm: "in", fing: "fwd" } },
      { d: 0.42, R: { hs: "S", off: [0.03, 0.06, -0.04] }, L: { hs: "S", off: [-0.03, 0.0, -0.04] } },
    ],
  },
  GIVE: {
    f: [
      both({ hs: "flatO", at: "space", off: [0.08, 0.05, -0.1], palm: "up", fing: "fwd+in" }),
      { d: 0.45, ...both({ hs: "Bo", off: [0.11, 0.0, 0.12], palm: "up", fing: "fwd" }) },
    ],
  },
  HURT: {
    f: [
      both({ hs: "1", at: "space", off: [0.06, 0.04, 0], palm: "back", fing: "in" }),
      ...rep(2, [{ d: 0.18, ...both({ off: [0.04, 0.04, 0], palm: "back+up" }) }, { d: 0.18, ...both({ off: [0.06, 0.04, 0], palm: "back+down" }) }]),
    ],
  },
  WRONG: {
    f: [
      { R: { hs: "Y", at: "chin", touch: "pip", off: [0, 0, 0.06], palm: "back", fing: "in" } },
      { d: 0.3, R: { off: [0, 0, 0.008] } },
    ],
  },
  CAR: {
    f: [
      both({ hs: "S", at: "space", off: [0.13, 0.04, 0.02], palm: "in+back", fing: "up" }),
      ...rep(2, [
        { d: 0.22, R: { off: [0.13, 0.09, 0.02] }, L: { off: [-0.13, -0.01, 0.02] } },
        { d: 0.22, R: { off: [0.13, -0.01, 0.02] }, L: { off: [-0.13, 0.09, 0.02] } },
      ]),
    ],
  },
};

// ---- Fingerspelling and numbers -----------------------------------------------------------

const LETTER_POSE = {
  C: { palm: "in+fwd", fing: "up" },
  O: { palm: "in+fwd", fing: "up" },
  D: { palm: "in+fwd", fing: "up" },
  X: { palm: "in+fwd", fing: "up" },
  G: { palm: "back", fing: "in" },
  H: { palm: "back+down", fing: "in" },
  P: { palm: "down+in", fing: "fwd+down" },
  Q: { palm: "back+in", fing: "down" },
  K: { palm: "in+fwd", fing: "up" },
};

// Frames for one letter. `again` marks the second of a double letter, which slides sideways.
export function letterSign(ch, again = false) {
  const p = LETTER_POSE[ch] || { palm: "fwd", fing: "up" };
  const x = again ? 0.04 : 0;
  const base = { hs: ch, at: "spell", touch: "center", off: [x, 0, 0], ...p };
  if (ch === "J") {
    return [
      { R: { ...base, off: [x, 0.02, 0] } },
      { d: 0.16, e: "lin", R: { off: [x, -0.03, 0.0], palm: "fwd+in" } },
      { d: 0.18, R: { off: [x - 0.03, -0.035, -0.01], palm: "back+in", fing: "up+in" } },
    ];
  }
  if (ch === "Z") {
    const pts = [[-0.03, 0.035], [0.03, 0.035], [-0.03, -0.025], [0.03, -0.025]];
    return pts.map(([dx, dy], i) => ({ d: i ? 0.14 : 0.3, R: { ...base, palm: "fwd", fing: "up+fwd", off: [x + dx, dy, 0] } }));
  }
  return [{ R: base }];
}

export function numberSign(n) {
  if (n === 10) {
    const b = { hs: "10", at: "spell", palm: "in", fing: "fwd" };
    return [{ R: b }, ...rep(2, [{ d: 0.12, R: { palm: "in+down" } }, { d: 0.12, R: { palm: "in+up" } }])];
  }
  const hs = String(n);
  const palm = n === 0 ? "in+fwd" : n <= 5 ? "back" : "fwd";
  return [{ R: { hs, at: "spell", touch: "center", palm, fing: "up" } }];
}

// Signs reached through another sign's motion, for the dictionary list.
export const SIGN_NOTES = {
  ILY: "I-love-you (one handshape)",
  "HE/SHE": "he / she / it (pointing)",
  CANT: "can't",
};
