// The signing avatar: a stylised person drawn with three.js. Hands are posed by pose.js; the
// arms follow by inverse kinematics, picking the elbow that keeps the wrist straight and the
// elbow low and clear of the body.

import {
  Scene, PerspectiveCamera, WebGLRenderer, Mesh, Group, MeshStandardMaterial, SphereGeometry,
  CylinderGeometry, LatheGeometry, TorusGeometry, BoxGeometry, Vector2, Vector3, Quaternion,
  HemisphereLight, DirectionalLight, DoubleSide, SRGBColorSpace, ACESFilmicToneMapping, OrbitControls, RoundedBoxGeometry,
} from "./vendor/three-r187.min.js";
import { NOSE, SHOULDER, UPPER_ARM, FOREARM, TORSO, TORSO_DEPTH, HEAD_DEPTH, headRadius, headShift, faceZ } from "./body.js";
import { FINGERS, FINGER_RADIUS, PALM, handPoints } from "./hands.js";
import { handWorldPoint } from "./pose.js";

const UP = new Vector3(0, 1, 0);
const V = (a) => new Vector3(a[0], a[1], a[2]);
const W = (a) => new Vector3(-a[0], a[1], a[2]); // signer coordinates -> world

const SKIN = 0xc98e6b;
const SHIRT = 0x23304a;

export class Avatar {
  constructor(canvas) {
    this.canvas = canvas;
    this.renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true });
    this.renderer.outputColorSpace = SRGBColorSpace;
    this.renderer.toneMapping = ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));

    this.scene = new Scene();
    this.camera = new PerspectiveCamera(30, 1, 0.05, 20);
    this.home = { pos: new Vector3(0, 1.38, 1.8), target: new Vector3(0, 1.285, 0.08) };
    this.camera.position.copy(this.home.pos);

    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.target.copy(this.home.target);
    this.controls.enablePan = false;
    this.controls.enableDamping = true;
    this.controls.minDistance = 0.9;
    this.controls.maxDistance = 3;
    this.controls.minAzimuthAngle = -1.3;
    this.controls.maxAzimuthAngle = 1.3;
    this.controls.minPolarAngle = 0.9;
    this.controls.maxPolarAngle = 2.0;
    this.controls.update();

    const hemi = new HemisphereLight(0xffffff, 0x8a7a6a, 1.5);
    const key = new DirectionalLight(0xffffff, 1.7);
    key.position.set(-0.8, 2.6, 2.2);
    const rim = new DirectionalLight(0xbcd4ff, 0.7);
    rim.position.set(1.2, 2.0, -1.5);
    this.scene.add(hemi, key, rim);

    this.skin = new MeshStandardMaterial({ color: SKIN, roughness: 0.62 });
    this.shirt = new MeshStandardMaterial({ color: SHIRT, roughness: 0.85 });
    this.buildBody();
    this.hands = { R: this.buildHand("R"), L: this.buildHand("L") };
    this.arms = { R: this.buildArm(), L: this.buildArm() };
    this.prevElbow = { R: null, L: null };
    this.face = { brows: 0, nod: 0, shake: 0, smile: 0.25, tilt: 0 };
    this.blink = { next: 2, t: -1 };
    this.resize();
    new ResizeObserver(() => this.resize()).observe(canvas.parentElement);
  }

  resize() {
    const el = this.canvas.parentElement;
    const w = el.clientWidth, h = el.clientHeight;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    // Narrow screens: step back so both hands stay in frame.
    this.camera.fov = 32 * Math.min(Math.max(1, 0.95 / (w / h)), 1.5);
    this.camera.updateProjectionMatrix();
  }

  resetView() {
    this.camera.position.copy(this.home.pos);
    this.controls.target.copy(this.home.target);
    this.controls.update();
  }

  // ---- Building -----------------------------------------------------------------------------

  ellipsoid(e, mat, seg = 32) {
    const m = new Mesh(new SphereGeometry(1, seg, Math.round(seg * 0.75)), mat);
    m.position.copy(W(e.c));
    m.scale.set(e.r[0], e.r[1], e.r[2]);
    return m;
  }

  buildBody() {
    const torso = new Mesh(new LatheGeometry(TORSO.map(([r, y]) => new Vector2(r, y)), 40), this.shirt);
    torso.scale.z = TORSO_DEPTH;
    const neck = new Mesh(new CylinderGeometry(0.044, 0.05, 0.14, 24), this.skin);
    neck.position.set(0, 1.47, -0.005);
    const collar = new Mesh(new TorusGeometry(0.052, 0.012, 10, 28), this.shirt);
    collar.rotation.x = Math.PI / 2;
    collar.scale.set(1, 0.85, 1);
    collar.position.set(0, 1.448, 0.0);
    this.scene.add(torso, neck, collar);

    for (const s of [1, -1]) {
      const sh = new Mesh(new SphereGeometry(0.05, 24, 18), this.shirt);
      sh.position.set(-s * SHOULDER[0], SHOULDER[1] - 0.004, SHOULDER[2]);
      this.scene.add(sh);
    }

    // Head: everything that nods and shakes hangs off a pivot at the top of the neck.
    this.head = new Group();
    this.head.position.set(0, 1.47, 0);
    this.scene.add(this.head);
    const add = (m) => { m.position.y -= 1.47; this.head.add(m); return m; };
    add(new Mesh(this.headGeometry(1, 1.474, 1.734), this.skin));
    add(this.ellipsoid(NOSE, this.skin, 16));

    // Hair: a slightly larger copy of the head, cut along a hairline that rises toward the
    // forehead. Vertices below the line fold inside the head, out of sight.
    const hairMat = new MeshStandardMaterial({ color: 0x2b1d14, roughness: 0.9, side: DoubleSide });
    const hairGeo = this.headGeometry(1.055, 1.5, 1.734);
    const hp = hairGeo.attributes.position;
    for (let i = 0; i < hp.count; i++) {
      const x = hp.getX(i), y = hp.getY(i), z = hp.getZ(i);
      const r = headRadius(y) * 1.055 * HEAD_DEPTH || 1;
      const front = Math.max(-1, Math.min(1, (z - headShift(y)) / r));
      const cut = front > 0 ? 1.618 + 0.05 * front ** 1.5 : 1.618 + 0.075 * front;
      if (y < cut) hp.setXYZ(i, x * 0.85, Math.max(y, cut - 0.004), z * 0.85);
    }
    hairGeo.computeVertexNormals();
    add(new Mesh(hairGeo, hairMat));

    for (const s of [1, -1]) {
      const ear = new Mesh(new SphereGeometry(1, 16, 12), this.skin);
      ear.scale.set(0.011, 0.026, 0.017);
      ear.position.set(s * (headRadius(1.6) + 0.002), 1.598, headShift(1.6) - 0.006);
      add(ear);
    }

    const white = new MeshStandardMaterial({ color: 0xf8f5ef, roughness: 0.4 });
    const iris = new MeshStandardMaterial({ color: 0x3a2618, roughness: 0.3 });
    const browMat = new MeshStandardMaterial({ color: 0x24170f, roughness: 0.9 });
    const lip = new MeshStandardMaterial({ color: 0x9a4a42, roughness: 0.55 });
    this.eyes = [];
    this.brows = [];
    for (const s of [1, -1]) {
      const x = s * 0.032, y = 1.618;
      const z = faceZ(x, y) - 0.006;
      const eye = new Group();
      eye.position.set(x, y - 1.47, z);
      const ball = new Mesh(new SphereGeometry(0.0125, 20, 14), white);
      ball.scale.set(1, 0.8, 0.6);
      const pupil = new Mesh(new SphereGeometry(0.0068, 16, 12), iris);
      pupil.position.z = 0.0062;
      pupil.scale.set(1, 1, 0.5);
      eye.add(ball, pupil);
      this.head.add(eye);
      this.eyes.push(eye);

      const brow = new Mesh(new BoxGeometry(0.028, 0.0045, 0.006), browMat);
      const by = 1.643;
      brow.position.set(s * 0.034, by - 1.47, faceZ(s * 0.034, by) + 0.001);
      brow.userData = { y: by - 1.47, s };
      this.head.add(brow);
      this.brows.push(brow);
    }
    this.mouth = new Mesh(new TorusGeometry(0.017, 0.0034, 8, 24, Math.PI), lip);
    this.mouth.position.set(0, 1.552 - 1.47, faceZ(0, 1.548) - 0.001);
    this.mouth.rotation.z = Math.PI;
    this.head.add(this.mouth);
  }

  // The head lathe between heights y0 and y1, scaled by k, with its depth and jaw shift.
  headGeometry(k, y0, y1) {
    const pts = [];
    for (let i = 0; i <= 40; i++) {
      const y = y0 + ((y1 - y0) * i) / 40;
      pts.push(new Vector2(Math.max(headRadius(y) * k, i === 0 || i === 40 ? 0 : 1e-4), y));
    }
    const g = new LatheGeometry(pts, 48);
    const pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i);
      pos.setZ(i, pos.getZ(i) * HEAD_DEPTH + headShift(y));
    }
    g.computeVertexNormals();
    return g;
  }

  // A tapered rod, posed between two points every frame.
  rod(r0, r1, mat, seg = 16) {
    const m = new Mesh(new CylinderGeometry(r1, r0, 1, seg, 1, true), mat);
    this.scene.add(m);
    return m;
  }
  ball(r, mat, seg = 16) {
    const m = new Mesh(new SphereGeometry(r, seg, Math.round(seg * 0.75)), mat);
    this.scene.add(m);
    return m;
  }

  buildArm() {
    return {
      upper: this.rod(0.05, 0.037, this.shirt, 20),
      elbow: this.ball(0.037, this.shirt, 20),
      fore: this.rod(0.037, 0.03, this.shirt, 20),
      cuff: this.ball(0.031, this.shirt, 16),
      wrist: this.ball(0.024, this.skin, 16),
    };
  }

  buildHand() {
    const h = { palm: new Mesh(new RoundedBoxGeometry(PALM.size[0], PALM.size[1], PALM.size[2], 3, 0.011), this.skin), fingers: {} };
    this.scene.add(h.palm);
    for (const n of [...FINGERS, "thumb"]) {
      const r = FINGER_RADIUS[n];
      const segs = n === "thumb" ? 2 : 3;
      h.fingers[n] = {
        rods: Array.from({ length: segs }, (_, i) => this.rod(r * (n === "thumb" && i === 0 ? 1.45 : 1 - i * 0.07), r * (n === "thumb" && i === 0 ? 1.05 : 0.93 - i * 0.07), this.skin, 12)),
        joints: Array.from({ length: segs + 1 }, (_, i) => this.ball(r * (n === "thumb" && i === 0 ? 1.45 : 1 - i * 0.07), this.skin, 12)),
      };
    }
    return h;
  }

  // ---- Posing -------------------------------------------------------------------------------

  placeRod(mesh, a, b) {
    const d = new Vector3().subVectors(b, a);
    const len = d.length();
    mesh.position.copy(a).addScaledVector(d, 0.5);
    mesh.quaternion.setFromUnitVectors(UP, d.divideScalar(len || 1));
    mesh.scale.set(1, len, 1);
  }

  poseHand(h, pose) {
    const pts = handPoints(pose.shape);
    const q = new Quaternion(pose.q[0], pose.q[1], pose.q[2], pose.q[3]);
    h.palm.position.copy(V(handWorldPoint(pose, PALM.c)));
    h.palm.quaternion.copy(q);
    for (const n of [...FINGERS, "thumb"]) {
      const chain = pts[n].map((p) => V(handWorldPoint(pose, p)));
      const f = h.fingers[n];
      f.joints.forEach((j, i) => j.position.copy(chain[i]));
      f.rods.forEach((r, i) => this.placeRod(r, chain[i], chain[i + 1]));
    }
  }

  // Two-bone IK. Of the circle of possible elbows, take the best-scoring one.
  solveElbow(side, S, Wr, handY) {
    const out = side === "R" ? -1 : 1; // world x direction away from the body
    const toW = new Vector3().subVectors(Wr, S);
    const d = Math.min(Math.max(toW.length(), Math.abs(UPPER_ARM - FOREARM) + 0.01), UPPER_ARM + FOREARM - 0.001);
    const dir = toW.clone().normalize();
    const x = (UPPER_ARM * UPPER_ARM - FOREARM * FOREARM + d * d) / (2 * d);
    const h = Math.sqrt(Math.max(UPPER_ARM * UPPER_ARM - x * x, 0));
    const u = new Vector3(0, -1, 0).addScaledVector(dir, dir.y).normalize();
    if (u.lengthSq() < 0.5) u.set(out, 0, 0).addScaledVector(dir, -dir.x * out).normalize();
    const v = new Vector3().crossVectors(dir, u).normalize();
    const c = S.clone().addScaledVector(dir, x);
    const prev = this.prevElbow[side];
    let best = null, bestScore = -Infinity;
    for (let i = 0; i < 36; i++) {
      const a = (i / 36) * Math.PI * 2;
      const E = c.clone().addScaledVector(u, Math.cos(a) * h).addScaledVector(v, Math.sin(a) * h);
      const fa = new Vector3().subVectors(Wr, E).normalize();
      const o = E.x * out;
      let s = 0.5 * fa.dot(handY);
      s -= 3 * E.y;
      s -= 10 * Math.max(0, E.y - (S.y - 0.12));
      if (E.z < 0.12) s -= 12 * Math.max(0, 0.17 - o);
      s -= 6 * Math.max(0, o - 0.3);
      s -= 5 * Math.max(0, -0.08 - E.z);
      if (prev) s -= 3 * E.distanceTo(prev);
      if (s > bestScore) { bestScore = s; best = E; }
    }
    return best;
  }

  poseArm(side, pose) {
    const arm = this.arms[side];
    const S = W(SHOULDER);
    if (side === "L") S.x = -S.x;
    const wrist = V(pose.pos);
    const q = new Quaternion(pose.q[0], pose.q[1], pose.q[2], pose.q[3]);
    const handY = new Vector3(0, 1, 0).applyQuaternion(q);
    let E = this.solveElbow(side, S, wrist, handY);
    const prev = this.prevElbow[side];
    if (prev) E = prev.clone().lerp(E, 0.5);
    // Keep the bone lengths after smoothing.
    E = S.clone().add(new Vector3().subVectors(E, S).setLength(UPPER_ARM));
    this.prevElbow[side] = E.clone();
    const wristReach = E.clone().add(new Vector3().subVectors(wrist, E).setLength(Math.min(FOREARM, E.distanceTo(wrist))));
    this.placeRod(arm.upper, S, E);
    arm.elbow.position.copy(E);
    const cuffEnd = E.clone().lerp(wristReach, 0.9);
    this.placeRod(arm.fore, E, cuffEnd);
    arm.cuff.position.copy(cuffEnd);
    arm.wrist.position.copy(wrist);
  }

  setPose(pose) {
    for (const side of ["R", "L"]) {
      this.poseArm(side, pose[side]);
      this.poseHand(this.hands[side], pose[side]);
    }
  }

  // brows: -1 (furrowed, wh-question) .. 1 (raised, yes/no question); nod/shake: radians.
  setFace(f) {
    Object.assign(this.face, f);
  }

  render(dt, time) {
    const f = this.face;
    this.head.rotation.set(f.nod + f.tilt, f.shake, 0);
    for (const b of this.brows) {
      b.position.y = b.userData.y + f.brows * 0.006;
      b.rotation.z = b.userData.s * (f.brows < 0 ? f.brows * 0.28 : f.brows * 0.08);
    }
    this.mouth.scale.set(1, 0.35 + f.smile * 0.9, 1);
    // Blink now and then.
    if (time > this.blink.next) { this.blink.t = 0; this.blink.next = time + 2.5 + Math.random() * 3; }
    let open = 1;
    if (this.blink.t >= 0) {
      this.blink.t += dt;
      open = Math.abs(1 - this.blink.t / 0.07);
      if (this.blink.t > 0.14) { this.blink.t = -1; open = 1; }
    }
    for (const e of this.eyes) e.scale.y = Math.max(open, 0.08);
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  }
}
