// The signing avatar: a rigged MakeHuman character (models/signer.glb) whose skeleton is driven
// by the sign solver.
//
// Each frame the solver gives, per hand, a wrist position, a hand orientation and a handshape
// (see pose.js / hands.js). Here that becomes bone rotations:
//  - arm: a two-bone solve picks the elbow, then the upper arm and forearm are turned rigidly
//    onto shoulder->elbow and elbow->wrist, with forearm twist shared by the two forearm bones;
//  - hand: the wrist bone takes the solver's hand orientation;
//  - fingers: every finger bone is aimed along the matching segment of the solver's hand
//    skeleton, whose proportions were measured from this model.
// Faces: eyebrows (bone offsets), blinks and eye movement, plus head nods, shakes and tilts.

import {
  Scene, PerspectiveCamera, WebGLRenderer, Vector3, Quaternion, Matrix4, Euler, Color,
  HemisphereLight, DirectionalLight, PMREMGenerator, MeshPhysicalMaterial,
  SRGBColorSpace, ACESFilmicToneMapping, PCFSoftShadowMap, DoubleSide,
  OrbitControls, RoomEnvironment, GLTFLoader,
} from "./vendor/three-r187.min.js";
import { MODEL, UPPER_ARM, FOREARM, HAND_SIZE } from "./body.js";
import { FINGERS, handPoints } from "./hands.js";

const V = (a) => new Vector3(a[0], a[1], a[2]);
const ID = new Quaternion();
const FINGER_BONE = { index: 2, middle: 3, ring: 4, pinky: 5 };
const FOV = 19.5;
const MAX_WRIST_BEND = (75 * Math.PI) / 180;

// Rotation whose local +Y is `a` and local +X lies toward `r`.
function frameQ(a, r) {
  const y = a.clone().normalize();
  const x = r.clone().addScaledVector(y, -r.dot(y)).normalize();
  const z = new Vector3().crossVectors(x, y);
  return new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(x, y, z));
}
// The rotation that carries the pair (aRest, rRest) onto (aNow, rNow).
const deltaQ = (aRest, rRest, aNow, rNow) => frameQ(aNow, rNow).multiply(frameQ(aRest, rRest).invert());

export class Avatar {
  constructor(canvas) {
    this.canvas = canvas;
    const r = (this.renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true }));
    r.outputColorSpace = SRGBColorSpace;
    r.toneMapping = ACESFilmicToneMapping;
    r.toneMappingExposure = 1.05;
    r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    r.shadowMap.enabled = true;
    r.shadowMap.type = PCFSoftShadowMap;

    this.scene = new Scene();
    const pmrem = new PMREMGenerator(r);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.6;

    this.camera = new PerspectiveCamera(FOV, 1, 0.05, 20);
    // Far back with a long lens, so hands held out toward the viewer are not blown up.
    this.home = { pos: new Vector3(0, 1.5, 3.0), target: new Vector3(0, 1.335, 0.08) };
    this.camera.position.copy(this.home.pos);
    const c = (this.controls = new OrbitControls(this.camera, canvas));
    c.target.copy(this.home.target);
    c.enablePan = false;
    c.enableDamping = true;
    c.minDistance = 1.0;
    c.maxDistance = 4.5;
    c.minAzimuthAngle = -1.3;
    c.maxAzimuthAngle = 1.3;
    c.minPolarAngle = 0.9;
    c.maxPolarAngle = 2.0;
    c.update();

    this.lights();
    this.prevElbow = { R: null, L: null };
    this.prevHinge = { R: null, L: null };
    this.face = { brows: 0, nod: 0, shake: 0, tilt: 0 };
    this.blink = { next: 1.5, t: -1 };
    this.gaze = { x: 0, y: 0, tx: 0, ty: 0, next: 1 };
    this.pose = null;
    this.loaded = false;
    this.resize();
    new ResizeObserver(() => this.resize()).observe(canvas.parentElement);

    const note = document.createElement("div");
    note.className = "stage-loading";
    note.textContent = "Loading the signer…";
    canvas.parentElement.append(note);
    this.ready = new GLTFLoader().loadAsync(MODEL.url).then(
      (gltf) => { this.setup(gltf.scene); note.remove(); },
      (err) => { note.textContent = "The signer could not be loaded. Check your connection and reload."; throw err; },
    );
  }

  lights() {
    const s = this.scene;
    s.add(new HemisphereLight(0xfff4ea, 0x6f6458, 0.5));
    const key = new DirectionalLight(0xfff1e4, 2.4);
    key.position.set(-0.9, 2.6, 2.3);
    key.target.position.set(0, 1.3, 0);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    Object.assign(key.shadow.camera, { left: -0.6, right: 0.6, top: 0.65, bottom: -0.6, near: 1.5, far: 5 });
    key.shadow.bias = -0.0003;
    key.shadow.normalBias = 0.01;
    s.add(key, key.target);
    const fill = new DirectionalLight(0xe6efff, 0.7);
    fill.position.set(1.6, 1.6, 1.8);
    s.add(fill);
    const rim = new DirectionalLight(0xdfe9ff, 1.5);
    rim.position.set(1.0, 2.2, -1.8);
    s.add(rim);
    const rim2 = new DirectionalLight(0xffe6d6, 0.9);
    rim2.position.set(-1.4, 1.8, -1.2);
    s.add(rim2);
  }

  // ---- Model setup ----------------------------------------------------------------------------

  setup(root) {
    root.scale.setScalar(MODEL.scale);
    root.position.fromArray(MODEL.offset);
    this.scene.add(root);
    this.root = root;

    this.bones = {};
    root.traverse((o) => {
      if (o.isBone) this.bones[o.name] = o;
      if (!o.isMesh) return;
      o.castShadow = o.receiveShadow = true;
      o.frustumCulled = false; // bounds are computed at rest, and the arms move a long way
      o.material = this.material(o.material);
    });
    for (const s of ["R", "L"]) this.bone(`wrist.${s}`).scale.setScalar(HAND_SIZE);
    root.updateMatrixWorld(true);

    this.rest = {};
    for (const s of ["R", "L"]) this.rest[s] = this.measureArm(s);
    const b = (n) => this.bone(n);
    this.headChain = ["neck02", "neck03", "head"].map((n) => ({ bone: b(n), q: this.wq(b(n)) }));
    this.headRest = this.wq(b("head"));
    this.eyes = ["eye.R", "eye.L"].map((n) => ({ bone: b(n), q: this.wq(b(n)) }));
    this.browBones = ["oculi01", "oculi02"].flatMap((n) =>
      ["R", "L"].map((s) => ({ bone: b(`${n}.${s}`), pos: b(`${n}.${s}`).position.clone(), inner: n === "oculi01", side: s })));
    this.lids = ["R", "L"].map((s) => ({ up: b(`orbicularis03.${s}`), lo: b(`orbicularis04.${s}`) }))
      .map((l) => ({ ...l, upQ: l.up.quaternion.clone(), loQ: l.lo.quaternion.clone() }));
    // Body that follows the hands: the chest turns a little, the shoulders lift with high arms.
    this.spine = ["spine03", "spine02", "spine01"].map((n) => ({ bone: b(n), q: this.wq(b(n)) }));
    this.clavicles = {};
    for (const s of ["R", "L"]) {
      const bone = b(`clavicle.${s}`);
      this.clavicles[s] = {
        bone, q: bone.quaternion.clone(), axis: new Vector3(0, 0, 1).applyQuaternion(this.wq(bone).invert()),
        S0: this.wp(b(`upperarm01.${s}`)).y,
      };
    }
    this.body = { yaw: 0, lift: { R: 0, L: 0 } };

    this.loaded = true;
    if (this.pose) this.setPose(this.pose);
  }

  // glTF names lose their dots ("upperarm01.R" -> "upperarm01R").
  bone(name) {
    const b = this.bones[name.replace(/\./g, "")];
    if (!b) throw new Error(`The model has no bone ${name}`);
    return b;
  }
  wp(bone) { return bone.getWorldPosition(new Vector3()); }
  wq(bone) { return bone.getWorldQuaternion(new Quaternion()); }

  // Give a bone a world-space orientation.
  setWorld(bone, q) {
    const pq = bone.parent.getWorldQuaternion(new Quaternion());
    bone.quaternion.copy(pq.invert().multiply(q));
    bone.updateMatrixWorld(true);
  }

  material(m) {
    const n = m.name;
    if (/body/.test(n)) {
      return new MeshPhysicalMaterial({
        name: n, map: m.map, normalMap: m.normalMap, roughness: 0.58,
        sheen: 0.3, sheenRoughness: 0.5, sheenColor: new Color(0xff9e80),
        clearcoat: 0.04, clearcoatRoughness: 0.6,
      });
    }
    if (/suit/.test(n)) {
      return new MeshPhysicalMaterial({
        name: n, color: 0x1c2436, normalMap: m.normalMap, roughness: 0.86,
        sheen: 0.5, sheenRoughness: 0.8, sheenColor: new Color(0x3d4a66),
      });
    }
    // Hair, brows, lashes and eyes are cut out of their textures' alpha.
    m.transparent = false;
    m.depthWrite = true;
    m.alphaTest = /eyebrow|eyelash/.test(n) ? 0.25 : 0.4;
    m.alphaToCoverage = true;
    if (/ponytail|hair|eyebrow|eyelash/.test(n)) m.side = DoubleSide;
    if (/ponytail|hair/.test(n)) m.roughness = 0.55;
    if (/high-poly|eye/.test(n) && !/eyebrow|eyelash/.test(n)) { m.roughness = 0.15; m.color.setRGB(0.82, 0.74, 0.7); }
    return m;
  }

  // Rest-pose measurements of one arm and hand, in world space.
  measureArm(s) {
    const b = (n) => this.bone(`${n}.${s}`);
    const r = { bones: {} };
    const keep = (n) => { const bone = b(n); r.bones[n] = { bone, q: this.wq(bone) }; return bone; };
    ["upperarm01", "upperarm02", "lowerarm01", "lowerarm02", "wrist"].forEach(keep);
    const S = this.wp(b("upperarm01")), E = this.wp(b("lowerarm01")), W = this.wp(b("wrist"));
    r.u = E.clone().sub(S);
    r.f = W.clone().sub(E);
    r.h = new Vector3().crossVectors(r.u, r.f).normalize();

    // The hand frame of hands.js: +Y wrist to middle knuckle, +X toward the thumb (mirrored on
    // the left hand, as the solver's left-hand frame is), +Z out of the palm.
    const Y = this.wp(b("finger3-1")).sub(W).normalize();
    const across = this.wp(b("finger2-1")).sub(this.wp(b("finger5-1")));
    if (s === "L") across.negate();
    const X = across.addScaledVector(Y, -across.dot(Y)).normalize();
    const Z = new Vector3().crossVectors(X, Y);
    r.hand = new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(X, Y, Z));
    r.handInv = r.hand.clone().invert();
    r.t = X.clone(); // forearm twist reference

    // Each finger bone: its orientation and its direction, both in the hand frame.
    r.fingers = [];
    const add = (name, next, seg) => {
      const bone = b(name);
      const q = this.wq(bone);
      const dir = next ? this.wp(b(next)).sub(this.wp(bone)) : new Vector3(0, 1, 0).applyQuaternion(q);
      r.fingers.push({ bone, L: r.handInv.clone().multiply(q), dir: dir.applyQuaternion(r.handInv).normalize(), seg });
    };
    for (const n of FINGERS) {
      const k = FINGER_BONE[n];
      add(`metacarpal${k - 1}`, null, null);
      add(`finger${k}-1`, `finger${k}-2`, [n, 0]);
      add(`finger${k}-2`, `finger${k}-3`, [n, 1]);
      add(`finger${k}-3`, null, [n, 2]);
    }
    add("finger1-1", "finger1-2", ["thumb", 0]);
    add("finger1-2", "finger1-3", ["thumb", 1]);
    add("finger1-3", null, ["thumb", 1]);
    return r;
  }

  // ---- Posing -------------------------------------------------------------------------------

  // Two-bone IK. Of the circle of possible elbows, take the best-scoring one: low and clear of
  // the body, and above all one that a real arm could use, with the wrist bent no more than a
  // wrist bends and the forearm twisted no more than a forearm twists.
  solveElbow(side, S, Wr, q) {
    const r = this.rest[side];
    const out = side === "R" ? -1 : 1; // world x direction away from the body
    const handY = new Vector3(0, 1, 0).applyQuaternion(q);
    const handX = new Vector3(1, 0, 0).applyQuaternion(q);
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
    for (let i = 0; i < 48; i++) {
      const a = (i / 48) * Math.PI * 2;
      const E = c.clone().addScaledVector(u, Math.cos(a) * h).addScaledVector(v, Math.sin(a) * h);
      const fa = new Vector3().subVectors(Wr, E).normalize();
      const ua = new Vector3().subVectors(E, S);
      const o = E.x * out;
      let s = 0;
      s -= 3 * E.y;
      s -= 10 * Math.max(0, E.y - (S.y - 0.12));
      s -= 4 * Math.max(0, E.y - (S.y - 0.22));
      if (E.z < 0.12) s -= 40 * Math.max(0, 0.18 - o); // keep out of the torso
      s -= 8 * Math.max(0, o - 0.27);
      s -= 5 * Math.max(0, -0.08 - E.z);
      // Wrist bend: the angle between forearm and fingers. Whatever a wrist cannot do is eased
      // out of the hand afterwards (poseArm), so this is a preference, not a limit.
      const bend = Math.acos(Math.min(1, Math.max(-1, fa.dot(handY))));
      s -= 0.5 * bend + 1.5 * Math.max(0, bend - 1.2);
      // Forearm twist away from the rest pose, comfortable within about 90 degrees either way.
      const hinge = new Vector3().crossVectors(ua, fa);
      if (hinge.lengthSq() > 1e-8) {
        const tw = deltaQ(r.f, r.h, fa, hinge.normalize()).invert().multiply(deltaQ(r.f, r.t, fa, handX));
        const twist = 2 * Math.acos(Math.min(1, Math.abs(tw.w)));
        s -= 0.3 * twist + 2 * Math.max(0, twist - 1.6);
      }
      if (prev) s -= 6 * E.distanceTo(prev);
      if (s > bestScore) { bestScore = s; best = E; }
    }
    return best;
  }

  poseArm(side, pose) {
    const r = this.rest[side];
    const B = r.bones;
    const q = new Quaternion(pose.q[0], pose.q[1], pose.q[2], pose.q[3]);
    const W = V(pose.pos);
    const S = this.wp(B.upperarm01.bone);
    const m = side === "L" ? -1 : 1;

    // A wrist bends about 75 degrees at most. Where the sign asks for more (pointing back at the
    // chest, say), turn the hand toward the forearm about the spot it touches, as a signer would.
    let E;
    for (let pass = 0; pass < 3; pass++) {
      E = this.solveElbow(side, S, W, q);
      const fa = W.clone().sub(E).normalize();
      const handY = new Vector3(0, 1, 0).applyQuaternion(q);
      const over = Math.acos(Math.min(1, Math.max(-1, fa.dot(handY)))) - MAX_WRIST_BEND;
      if (over <= 0.02 || pass === 2) break;
      const axis = new Vector3().crossVectors(handY, fa);
      if (axis.lengthSq() < 1e-10) break;
      const ease = new Quaternion().setFromAxisAngle(axis.normalize(), over);
      const pv = pose.pivot ? new Vector3(pose.pivot[0] * m, pose.pivot[1], pose.pivot[2]) : new Vector3(0, 0.05, 0);
      const pivotW = W.clone().add(pv.clone().applyQuaternion(q));
      q.premultiply(ease);
      W.copy(pivotW).sub(pv.applyQuaternion(q));
    }
    const prev = this.prevElbow[side];
    if (prev) E = prev.clone().lerp(E, this.ease.elbow);
    E = S.clone().add(E.clone().sub(S).setLength(UPPER_ARM));
    this.prevElbow[side] = E.clone();

    const u = E.clone().sub(S);
    const f = W.clone().sub(E);
    let h = new Vector3().crossVectors(u, f);
    const ph = this.prevHinge[side];
    if (h.lengthSq() < 1e-6 * u.lengthSq() * f.lengthSq()) h = ph ? ph.clone() : r.h.clone();
    h.normalize();
    // Ease the elbow's bend axis between frames, so the forearm never snaps its twist.
    if (ph) h = ph.clone().lerp(h, this.ease.hinge).normalize();
    this.prevHinge[side] = h.clone();

    const R0 = deltaQ(r.u, r.h, u, h);
    this.setWorld(B.upperarm01.bone, R0.clone().multiply(B.upperarm01.q));
    this.setWorld(B.upperarm02.bone, R0.clone().multiply(B.upperarm02.q));

    // Forearm: bend about the elbow, and twist toward the hand's thumb side.
    const R1 = deltaQ(r.f, r.h, f, h);
    const handX = new Vector3(1, 0, 0).applyQuaternion(q);
    const Rt = deltaQ(r.f, r.t, f, handX);
    this.setWorld(B.lowerarm01.bone, R1.clone().slerp(Rt, 0.45).multiply(B.lowerarm01.q));
    this.setWorld(B.lowerarm02.bone, Rt.clone().multiply(B.lowerarm02.q));

    // Hand and fingers.
    const handQ = q.clone().multiply(r.handInv);
    this.setWorld(B.wrist.bone, handQ.clone().multiply(B.wrist.q));
    const pts = handPoints(pose.shape);
    const seg = (chain, i) => {
      const a = chain[i], b = chain[i + 1];
      return new Vector3((b[0] - a[0]) * m, b[1] - a[1], b[2] - a[2]).normalize();
    };
    let last = ID;
    for (const fb of r.fingers) {
      let R = ID;
      if (fb.seg) {
        const [name, i] = fb.seg;
        if (name === "thumb" && fb.bone.name.endsWith("3" + side)) R = last; // the thumb's last bone rides with the one before
        else R = new Quaternion().setFromUnitVectors(fb.dir, seg(pts[name], i));
      }
      last = R;
      this.setWorld(fb.bone, q.clone().multiply(R).multiply(fb.L));
    }
  }

  // dt: seconds since the last pose, so smoothing runs at the same pace at any frame rate.
  setPose(pose, dt = 1 / 60) {
    this.pose = pose;
    if (!this.loaded) return;
    const follow = (rate) => 1 - Math.exp(-rate * Math.min(dt, 0.1));
    this.ease = { elbow: follow(35), hinge: follow(25) };
    this.poseBody(pose, follow(4), follow(8));
    for (const side of ["R", "L"]) this.poseArm(side, pose[side]);
  }

  // The chest turns slightly toward where the hands are working, and a shoulder lifts when its
  // elbow comes up, as a real signer's does. The head keeps its own aim (poseFace).
  poseBody(pose, turnRate, liftRate) {
    const B = this.body;
    const x = (pose.R.pos[0] + pose.L.pos[0]) / 2; // world x: negative toward the signer's right
    const yaw = Math.min(0.05, Math.max(-0.05, x * 0.35));
    B.yaw += (yaw - B.yaw) * turnRate;
    [0.35, 0.7, 1].forEach((k, i) => {
      const { bone, q } = this.spine[i];
      this.setWorld(bone, new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), B.yaw * k).multiply(q));
    });
    for (const side of ["R", "L"]) {
      const c = this.clavicles[side];
      const E = this.prevElbow[side];
      const lift = E ? Math.min(0.16, Math.max(0, (E.y - (c.S0 - 0.2)) * 0.9)) : 0;
      B.lift[side] += (lift - B.lift[side]) * liftRate;
      const angle = side === "R" ? -B.lift[side] : B.lift[side];
      c.bone.quaternion.copy(c.q).multiply(new Quaternion().setFromAxisAngle(c.axis, angle));
      c.bone.updateMatrixWorld(true);
    }
  }

  // brows: -1 (furrowed, wh-question) .. 1 (raised, yes/no question); nod/shake/tilt: radians.
  setFace(f) {
    Object.assign(this.face, f);
  }

  poseFace(dt, time) {
    const f = this.face;
    // Head: the turn is shared down the neck.
    const D = new Quaternion().setFromEuler(new Euler(f.nod + f.tilt, f.shake, 0, "YXZ"));
    [0.25, 0.55, 1].forEach((k, i) => {
      const { bone, q } = this.headChain[i];
      this.setWorld(bone, ID.clone().slerp(D, k).multiply(q));
    });
    const head = this.wq(this.headChain[2].bone);
    const scale = this.root.scale.x;

    // Eyebrows: raised for yes/no questions, drawn down and together for wh-questions.
    const up = Math.max(f.brows, 0), knit = Math.max(-f.brows, 0);
    const headDelta = head.clone().multiply(this.headRest.clone().invert());
    for (const b of this.browBones) {
      const toMid = b.side === "R" ? 1 : -1; // world x toward the face's midline
      // The inner brow bone hangs from the outer one, so its offset adds to the outer's.
      // Offset in world space with the head at rest; turned with the head, then put in the
      // bone's parent frame.
      const d = new Vector3(
        b.inner ? toMid * knit * 0.0028 : 0,
        up * (b.inner ? 0.0012 : 0.0042) - knit * (b.inner ? 0.0026 : 0.0018),
        b.inner ? knit * 0.001 : 0,
      ).applyQuaternion(headDelta).divideScalar(scale);
      const pq = this.wq(b.bone.parent).invert();
      b.bone.position.copy(b.pos).add(d.applyQuaternion(pq));
    }

    // Blinks, and lids that open a touch with raised brows.
    if (time > this.blink.next) { this.blink.t = 0; this.blink.next = time + 2.2 + Math.random() * 3.2; }
    let close = 0;
    if (this.blink.t >= 0) {
      this.blink.t += dt;
      close = Math.max(0, 1 - Math.abs(1 - this.blink.t / 0.075));
      if (this.blink.t > 0.15) { this.blink.t = -1; close = 0; }
    }
    for (const l of this.lids) {
      l.up.quaternion.copy(l.upQ).multiply(new Quaternion().setFromEuler(new Euler(up * 0.07 - knit * 0.06 - close * 0.62, 0, 0)));
      l.lo.quaternion.copy(l.loQ).multiply(new Quaternion().setFromEuler(new Euler(-close * 0.18, 0, 0)));
    }

    // Small eye movements.
    if (time > this.gaze.next) {
      this.gaze.tx = (Math.random() - 0.5) * 0.12;
      this.gaze.ty = (Math.random() - 0.5) * 0.06;
      this.gaze.next = time + 1.2 + Math.random() * 2.5;
    }
    this.gaze.x += (this.gaze.tx - this.gaze.x) * Math.min(1, dt * 20);
    this.gaze.y += (this.gaze.ty - this.gaze.y) * Math.min(1, dt * 20);
    const look = new Quaternion().setFromEuler(new Euler(-this.gaze.y, this.gaze.x, 0, "YXZ"));
    for (const e of this.eyes) this.setWorld(e.bone, headDelta.clone().multiply(look).multiply(e.q));
    this.root.updateMatrixWorld(true);
  }

  resize() {
    const el = this.canvas.parentElement;
    const w = el.clientWidth, h = el.clientHeight;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.fov = FOV * Math.min(Math.max(1, 0.95 / (w / h)), 1.5);
    this.camera.updateProjectionMatrix();
  }

  resetView() {
    this.camera.position.copy(this.home.pos);
    this.controls.target.copy(this.home.target);
    this.controls.update();
  }

  render(dt, time) {
    if (this.loaded) this.poseFace(dt, time);
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  }
}
