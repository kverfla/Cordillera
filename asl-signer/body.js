// Body measurements of the signing avatar, shared by the renderer (avatar.js) and the sign
// solver (pose.js) so that "touch the chin" lands where the model's chin actually is.
//
// Signer coordinates, in metres: +x is the signer's right (the dominant side), +y is up,
// +z is forward, toward the viewer. The renderer's world has the avatar facing the camera, so
// world x = -signer x.
//
// The avatar is a MakeHuman character (models/signer.glb, built with Blender + MPFB; see
// models/README.md). Every number below was measured from that model after it is scaled by
// MODEL.scale and moved by MODEL.offset, so rebuilding the model means measuring again.

export const MODEL = {
  url: "./models/signer.glb",
  scale: 1.08, // the MakeHuman base is 1.60 m tall; scaled, she is about 1.73 m
  offset: [0, 0.03, -0.0257],
};

export const SHOULDER = [0.1691, 1.392, -0.0032]; // shoulder joint, right side
export const UPPER_ARM = 0.2522;
export const FOREARM = 0.23;
// The model's hands are drawn at HAND_SIZE of their built size: MakeHuman's hands read as
// large on screen, mostly because they are held closer to the camera than the body.
export const HAND_SIZE = 0.93;
// Thumb targets and contact offsets in hands.js were authored for a hand this much larger.
export const HAND_SCALE = 1.06 * HAND_SIZE;

// Named places a sign can touch or start from. Entries with x > 0 are on the dominant side;
// each gets a mirrored twin with an "L" suffix (eye / eyeL). Face points sit a few millimetres
// off the skin so a touching hand rests on it rather than in it.
const BASE = {
  forehead: [0, 1.69, 0.12],
  temple: [0.068, 1.672, 0.084],
  eye: [0.0307, 1.641, 0.121],
  nose: [0, 1.607, 0.143],
  mouth: [0, 1.576, 0.135],
  chin: [0, 1.548, 0.124],
  cheek: [0.056, 1.598, 0.103],
  ear: [0.093, 1.63, 0.02],
  neck: [0, 1.452, 0.054],
  shoulder: [0.135, 1.37, 0.085],
  chest: [0, 1.305, 0.139],
  stomach: [0, 1.12, 0.131],
  space: [0, 1.22, 0.32], // neutral signing space in front of the body
  spell: [0.145, 1.33, 0.29], // where fingerspelling happens
  thigh: [0.12, 0.9, 0.13],
};

export const LANDMARKS = { ...BASE };
for (const [name, p] of Object.entries(BASE)) {
  if (p[0] > 0) LANDMARKS[name + "L"] = [-p[0], p[1], p[2]];
}
