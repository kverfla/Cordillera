// The signing avatar, drawn with three.js. The body is built from the cross-sections in
// body.js; arms are smooth tubes rebuilt every frame from inverse kinematics; hands are posed by
// pose.js. Lighting is a soft studio setup with an environment map and soft shadows.

import {
  Scene, PerspectiveCamera, WebGLRenderer, Mesh, Group, MeshPhysicalMaterial, MeshStandardMaterial,
  SphereGeometry, CylinderGeometry, TorusGeometry, TubeGeometry, BufferGeometry, Float32BufferAttribute,
  CatmullRomCurve3, CanvasTexture, Vector3, Quaternion, Color, HemisphereLight, DirectionalLight,
  PMREMGenerator, RoomEnvironment, SRGBColorSpace, ACESFilmicToneMapping, PCFSoftShadowMap,
  RepeatWrapping, OrbitControls,
} from "./vendor/three-r187.min.js";
import {
  SHOULDER, UPPER_ARM, FOREARM, HAND_SCALE, HEAD_DY, EYE, NOSE, HEAD_Y, NECK_Y, TORSO_Y,
  headSection, neckSection, torsoSection, faceDisp, chestDisp, headFront,
} from "./body.js";
import { FINGERS, FINGER_RADIUS, handPoints } from "./hands.js";
import { handWorldPoint, quatRotate } from "./pose.js";

const UP = new Vector3(0, 1, 0);
const V = (a) => new Vector3(a[0], a[1], a[2]);

const PALETTE = {
  skin: 0xa86c4f,
  blush: 0xb4604c,
  lip: 0xa24f4e,
  hair: 0x2a1a12,
  top: 0x1c2436,
  iris: "#5a3b24",
  nail: 0xd9a493,
  gold: 0xd6b06a,
};

const smoothstep = (a, b, x) => {
  const t = Math.min(Math.max((x - a) / (b - a), 0), 1);
  return t * t * (3 - 2 * t);
};

// A point on a superellipse cross-section (see body.js) at angle a, grown outward by `grow`.
function sectionPoint(sec, a, y, grow = 0, disp = null) {
  const sa = Math.sin(a), ca = Math.cos(a);
  const n = ca >= 0 ? sec.nf : 2;
  const d = (ca >= 0 ? sec.df : sec.db) + grow;
  const x = (sec.w + grow) * Math.sign(sa) * Math.pow(Math.abs(sa), 2 / n);
  let z = sec.s + d * Math.sign(ca) * Math.pow(Math.abs(ca), 2 / n);
  if (disp && ca > 0) z += disp(x, y) * smoothstep(0, 0.35, ca);
  return [x, y, z];
}

// A closed surface swept through cross-sections from y0 to y1. `point(a, y)` gives a vertex.
function sweptGeometry(point, y0, y1, rows, cols) {
  const pos = [], uv = [], idx = [];
  for (let i = 0; i <= rows; i++) {
    const v = i / rows;
    const y = y0 + (y1 - y0) * (0.5 - 0.5 * Math.cos(Math.PI * v)); // denser at the ends
    for (let j = 0; j <= cols; j++) {
      const a = -Math.PI + (2 * Math.PI * j) / cols;
      pos.push(...point(a, y));
      uv.push(j / cols, v);
    }
  }
  const w = cols + 1;
  for (let i = 0; i < rows; i++) {
    for (let j = 0; j < cols; j++) {
      const a = i * w + j, b = a + w;
      idx.push(a, a + 1, b, b, a + 1, b + 1);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  // Make sure the outside faces out: the vertex nearest the front should face +z.
  let best = 0;
  for (let k = 0; k < pos.length / 3; k++) if (pos[k * 3 + 2] > pos[best * 3 + 2]) best = k;
  if (g.attributes.normal.getZ(best) < 0) {
    const ix = g.index.array;
    for (let k = 0; k < ix.length; k += 3) [ix[k + 1], ix[k + 2]] = [ix[k + 2], ix[k + 1]];
    g.computeVertexNormals();
  }
  return g;
}

// A tube whose centre line and radius change every frame (arms).
class Tube {
  constructor(rings, segs, material) {
    this.rings = rings;
    this.segs = segs;
    const idx = [];
    const w = segs + 1;
    for (let i = 0; i < rings - 1; i++) {
      for (let j = 0; j < segs; j++) {
        const a = i * w + j, b = a + w;
        idx.push(a, b, a + 1, b, b + 1, a + 1);
      }
    }
    this.geo = new BufferGeometry();
    this.geo.setAttribute("position", new Float32BufferAttribute(new Float32Array(rings * w * 3), 3));
    this.geo.setIndex(idx);
    this.mesh = new Mesh(this.geo, material);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
  }

  // centers: Vector3[] (length = rings), radii: number[].
  update(centers, radii) {
    const p = this.geo.attributes.position.array;
    const t = new Vector3(), n = new Vector3(), b = new Vector3(), tmp = new Vector3();
    for (let i = 0; i < this.rings; i++) {
      const a = centers[Math.max(i - 1, 0)], c = centers[Math.min(i + 1, this.rings - 1)];
      t.subVectors(c, a).normalize();
      if (i === 0) {
        n.set(0, 0, 1);
        if (Math.abs(t.dot(n)) > 0.9) n.set(1, 0, 0);
      }
      n.addScaledVector(t, -n.dot(t)).normalize(); // parallel transport
      b.crossVectors(t, n);
      for (let j = 0; j <= this.segs; j++) {
        const th = (j / this.segs) * Math.PI * 2;
        tmp.copy(centers[i]).addScaledVector(n, Math.cos(th) * radii[i]).addScaledVector(b, Math.sin(th) * radii[i]);
        const k = (i * (this.segs + 1) + j) * 3;
        p[k] = tmp.x; p[k + 1] = tmp.y; p[k + 2] = tmp.z;
      }
    }
    this.geo.attributes.position.needsUpdate = true;
    this.geo.computeVertexNormals();
  }
}

// ---- Textures drawn on a canvas ------------------------------------------------------------------

// Eyeball texture, equirectangular with the pupil at the top pole (the ball is turned to face
// forward): pupil, iris with fibres and a dark rim, then the white.
function eyeTexture() {
  const W = 256, H = 128;
  const c = document.createElement("canvas");
  c.width = W; c.height = H;
  const g = c.getContext("2d");
  g.fillStyle = "#f3eee8";
  g.fillRect(0, 0, W, H);
  const irisRows = H * 0.175, pupilRows = H * 0.07;
  const grad = g.createLinearGradient(0, 0, 0, irisRows);
  grad.addColorStop(0, "#3d2615");
  grad.addColorStop(0.55, PALETTE.iris);
  grad.addColorStop(0.85, "#6d4a2c");
  grad.addColorStop(1, "#24160c");
  g.fillStyle = grad;
  g.fillRect(0, 0, W, irisRows);
  for (let i = 0; i < 160; i++) {
    g.strokeStyle = `rgba(${150 + Math.random() * 60},${100 + Math.random() * 40},${50 + Math.random() * 30},${0.25 + Math.random() * 0.3})`;
    g.lineWidth = 1;
    const x = Math.random() * W;
    g.beginPath(); g.moveTo(x, pupilRows); g.lineTo(x + (Math.random() - 0.5) * 3, irisRows * (0.75 + Math.random() * 0.2)); g.stroke();
  }
  g.fillStyle = "#0b0705";
  g.fillRect(0, 0, W, pupilRows);
  // A soft shadow toward the back of the white.
  const shade = g.createLinearGradient(0, irisRows, 0, H);
  shade.addColorStop(0, "rgba(0,0,0,0)");
  shade.addColorStop(1, "rgba(120,80,70,0.35)");
  g.fillStyle = shade;
  g.fillRect(0, irisRows, W, H - irisRows);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}

// Hair: fine strands running along the texture's v direction.
function hairTexture() {
  const W = 512, H = 256;
  const c = document.createElement("canvas");
  c.width = W; c.height = H;
  const g = c.getContext("2d");
  g.fillStyle = "#2a1a12";
  g.fillRect(0, 0, W, H);
  for (let i = 0; i < 1400; i++) {
    const x = Math.random() * W;
    const l = 30 + Math.random() * 60;
    g.strokeStyle = `rgba(${70 + Math.random() * 60},${45 + Math.random() * 35},${30 + Math.random() * 20},${0.15 + Math.random() * 0.35})`;
    g.lineWidth = 0.6 + Math.random() * 1.2;
    g.beginPath(); g.moveTo(x, 0); g.bezierCurveTo(x + 3, H * 0.3, x - 3, H * 0.7, x + (Math.random() - 0.5) * 6, H); g.stroke();
    if (l > 80) { g.strokeStyle = "rgba(15,8,5,0.35)"; g.beginPath(); g.moveTo(x + 2, 0); g.lineTo(x + 2, H); g.stroke(); }
  }
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.wrapS = t.wrapT = RepeatWrapping;
  return t;
}

// Fabric: a faint knit.
function knitTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d");
  g.fillStyle = "#808080";
  g.fillRect(0, 0, 64, 64);
  for (let y = 0; y < 64; y += 4) for (let x = 0; x < 64; x += 4) {
    g.fillStyle = `rgba(${(x + y) % 8 ? 255 : 0},${(x + y) % 8 ? 255 : 0},${(x + y) % 8 ? 255 : 0},0.08)`;
    g.fillRect(x, y, 2, 4);
  }
  const t = new CanvasTexture(c);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.repeat.set(40, 40);
  return t;
}

// ---- The avatar -------------------------------------------------------------------------------

export class Avatar {
  constructor(canvas) {
    this.canvas = canvas;
    const r = (this.renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true }));
    r.outputColorSpace = SRGBColorSpace;
    r.toneMapping = ACESFilmicToneMapping;
    r.toneMappingExposure = 1.0;
    r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    r.shadowMap.enabled = true;
    r.shadowMap.type = PCFSoftShadowMap;

    this.scene = new Scene();
    const pmrem = new PMREMGenerator(r);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.55;

    this.camera = new PerspectiveCamera(30, 1, 0.05, 20);
    this.home = { pos: new Vector3(0, 1.38, 1.8), target: new Vector3(0, 1.285, 0.08) };
    this.camera.position.copy(this.home.pos);
    const c = (this.controls = new OrbitControls(this.camera, canvas));
    c.target.copy(this.home.target);
    c.enablePan = false;
    c.enableDamping = true;
    c.minDistance = 0.8;
    c.maxDistance = 3;
    c.minAzimuthAngle = -1.3;
    c.maxAzimuthAngle = 1.3;
    c.minPolarAngle = 0.9;
    c.maxPolarAngle = 2.0;
    c.update();

    this.lights();
    this.materials();
    this.buildBody();
    this.buildHead();
    this.hands = { R: this.buildHand("R"), L: this.buildHand("L") };
    this.arms = { R: this.buildArm(), L: this.buildArm() };
    this.prevElbow = { R: null, L: null };
    this.face = { brows: 0, nod: 0, shake: 0, tilt: 0 };
    this.blink = { next: 1.5, t: -1 };
    this.gaze = { x: 0, y: 0, tx: 0, ty: 0, next: 1 };
    this.resize();
    new ResizeObserver(() => this.resize()).observe(canvas.parentElement);
  }

  lights() {
    const s = this.scene;
    s.add(new HemisphereLight(0xfff4ea, 0x6f6458, 0.55));
    const key = new DirectionalLight(0xfff1e4, 2.3);
    key.position.set(-0.9, 2.5, 2.3);
    key.target.position.set(0, 1.25, 0);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    Object.assign(key.shadow.camera, { left: -0.55, right: 0.55, top: 0.6, bottom: -0.6, near: 1.5, far: 5 });
    key.shadow.bias = -0.0004;
    key.shadow.normalBias = 0.012;
    s.add(key, key.target);
    const fill = new DirectionalLight(0xe6efff, 0.6);
    fill.position.set(1.6, 1.6, 1.8);
    s.add(fill);
    const rim = new DirectionalLight(0xdfe9ff, 1.6);
    rim.position.set(1.0, 2.2, -1.8);
    s.add(rim);
    const rim2 = new DirectionalLight(0xffe6d6, 0.9);
    rim2.position.set(-1.4, 1.8, -1.2);
    s.add(rim2);
  }

  materials() {
    const skin = { roughness: 0.55, sheen: 0.35, sheenRoughness: 0.45, sheenColor: new Color(0xff9e80), clearcoat: 0.06, clearcoatRoughness: 0.6 };
    this.skin = new MeshPhysicalMaterial({ color: PALETTE.skin, ...skin });
    this.faceSkin = new MeshPhysicalMaterial({ color: 0xffffff, vertexColors: true, ...skin });
    const knit = knitTexture();
    this.top = new MeshPhysicalMaterial({
      color: PALETTE.top, roughness: 0.88, sheen: 0.6, sheenRoughness: 0.8, sheenColor: new Color(0x3d4a66),
      bumpMap: knit, bumpScale: 0.15,
    });
    this.hairTex = hairTexture();
    this.hair = new MeshPhysicalMaterial({
      color: 0xbfb2a8, map: this.hairTex, roughness: 0.5, sheen: 0.6, sheenRoughness: 0.4, sheenColor: new Color(0x5a3a26),
    });
    this.lip = new MeshPhysicalMaterial({ color: PALETTE.lip, roughness: 0.35, clearcoat: 0.3, clearcoatRoughness: 0.4 });
    this.dark = new MeshStandardMaterial({ color: 0x1a110c, roughness: 0.8 });
    this.nail = new MeshPhysicalMaterial({ color: PALETTE.nail, roughness: 0.25, clearcoat: 0.8, clearcoatRoughness: 0.2 });
    this.gold = new MeshPhysicalMaterial({ color: PALETTE.gold, metalness: 1, roughness: 0.25 });
  }

  resize() {
    const el = this.canvas.parentElement;
    const w = el.clientWidth, h = el.clientHeight;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.fov = 32 * Math.min(Math.max(1, 0.95 / (w / h)), 1.5);
    this.camera.updateProjectionMatrix();
  }

  resetView() {
    this.camera.position.copy(this.home.pos);
    this.controls.target.copy(this.home.target);
    this.controls.update();
  }

  add(mesh, parent = this.scene, shadow = true) {
    mesh.castShadow = shadow;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }

  // ---- Torso, neck and shoulders -------------------------------------------------------------------

  buildBody() {
    // Skin under the neckline.
    const skin = sweptGeometry((a, y) => sectionPoint(torsoSection(y), a, y, 0, chestDisp), 1.3, TORSO_Y[1], 30, 64);
    this.add(new Mesh(skin, this.skin));

    // The top: a shell over the torso, scooped at the neck. Above the neckline it folds just
    // under the skin.
    const neckline = (a) => {
      const f = Math.abs(a) / Math.PI; // 0 front .. 1 back
      return 1.378 + 0.052 * smoothstep(0, 0.55, f) + 0.012 * smoothstep(0.55, 1, f);
    };
    const top = sweptGeometry((a, y) => {
      const sec = torsoSection(y);
      if (y > neckline(a)) {
        const p = sectionPoint(torsoSection(neckline(a)), a, neckline(a), -0.002, chestDisp);
        return [p[0] * 0.98, Math.min(y, neckline(a) + 0.002), p[2] * 0.98];
      }
      return sectionPoint(sec, a, y, 0.004, chestDisp);
    }, TORSO_Y[0], TORSO_Y[1], 90, 72);
    this.torso = this.add(new Mesh(top, this.top));

    // Folded collar edge along the neckline.
    const pts = [];
    for (let i = 0; i <= 64; i++) {
      const a = -Math.PI + (i / 64) * Math.PI * 2;
      const y = neckline(a);
      pts.push(V(sectionPoint(torsoSection(y), a, y, 0.0035, chestDisp)));
    }
    this.add(new Mesh(new TubeGeometry(new CatmullRomCurve3(pts, true), 128, 0.0032, 8, true), this.top));

    const neck = sweptGeometry((a, y) => sectionPoint(neckSection(y), a, y), NECK_Y[0], NECK_Y[1], 16, 48);
    this.add(new Mesh(neck, this.skin));

    for (const s of [1, -1]) {
      const cap = this.add(new Mesh(new SphereGeometry(0.038, 32, 24), this.top));
      cap.position.set(s * (SHOULDER[0] - 0.006), SHOULDER[1] - 0.006, SHOULDER[2]);
      cap.scale.set(1, 0.9, 1.0);
    }
  }

  // ---- Head and face -----------------------------------------------------------------------------

  buildHead() {
    const pivotY = 1.5;
    this.head = new Group();
    this.head.position.set(0, pivotY, 0);
    this.scene.add(this.head);
    const g = new Group();
    g.position.y = -pivotY + HEAD_DY; // children are placed in the head's own frame (body.js)
    this.head.add(g);

    // Skin with a little colour: blush on the cheeks, warmth on nose and ears, shade in the sockets.
    const geo = sweptGeometry((a, y) => sectionPoint(headSection(y), a, y, 0, faceDisp), HEAD_Y[0], HEAD_Y[1], 110, 96);
    const base = new Color(PALETTE.skin), blush = new Color(PALETTE.blush), shade = new Color(0x8a5a48);
    const pos = geo.attributes.position, col = [];
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      const c = base.clone();
      const front = z > 0.03 ? 1 : 0;
      const cheek = front * Math.exp(-0.5 * (((Math.abs(x) - 0.047) / 0.017) ** 2 + ((y - 1.574) / 0.016) ** 2));
      const sock = front * Math.exp(-0.5 * (((Math.abs(x) - EYE.x) / 0.016) ** 2 + ((y - EYE.y - 0.004) / 0.01) ** 2));
      c.lerp(blush, 0.32 * cheek);
      c.lerp(shade, 0.28 * sock);
      col.push(c.r, c.g, c.b);
    }
    geo.setAttribute("color", new Float32BufferAttribute(col, 3));
    this.add(new Mesh(geo, this.faceSkin), g);

    this.buildNose(g);
    this.buildEyes(g);
    this.buildMouth(g);
    this.buildEars(g);
    this.buildHair(g);
  }

  buildNose(g) {
    const fz = (x, y) => headFront(x, y);
    const [tx, ty] = NOSE.tip;
    // Bridge: a long ellipsoid from between the eyes to the tip.
    const bridge = this.add(new Mesh(new SphereGeometry(1, 24, 18), this.skin), g);
    const top = new Vector3(0, NOSE.bridgeTop, fz(0, NOSE.bridgeTop) + 0.001);
    const tip = new Vector3(tx, ty, fz(tx, ty) + NOSE.out);
    bridge.position.copy(top).lerp(tip, 0.5);
    bridge.quaternion.setFromUnitVectors(UP, new Vector3().subVectors(top, tip).normalize());
    bridge.scale.set(0.0062, top.distanceTo(tip) * 0.55, 0.0068);
    const tipM = this.add(new Mesh(new SphereGeometry(NOSE.tipR, 24, 18), this.skin), g);
    tipM.position.copy(tip).add(new Vector3(0, -0.001, -0.004));
    tipM.scale.set(1, 0.9, 0.95);
    for (const s of [1, -1]) {
      const ala = this.add(new Mesh(new SphereGeometry(0.0058, 16, 12), this.skin), g);
      ala.position.set(s * 0.0098, ty - 0.004, fz(0.0098, ty) + 0.004);
      ala.scale.set(0.95, 0.85, 1);
      const nostril = this.add(new Mesh(new SphereGeometry(0.0024, 12, 8), new MeshStandardMaterial({ color: 0x4a2a1e, roughness: 0.8 })), g, false);
      nostril.position.set(s * 0.0052, ty - 0.0088, tip.z - 0.0075);
      nostril.scale.set(1.2, 0.5, 1);
    }
  }

  buildEyes(g) {
    const tex = eyeTexture();
    const ballMat = new MeshPhysicalMaterial({ map: tex, roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.05 });
    const lidMat = this.skin;
    const lash = new MeshStandardMaterial({ color: 0x120a07, roughness: 0.7 });
    this.eyes = [];
    this.lids = [];
    for (const s of [1, -1]) {
      const x = s * EYE.x, y = EYE.y;
      const c = new Vector3(x, y, headFront(EYE.x, y) - EYE.r * 0.42 + 0.0045);
      const eye = new Group();
      eye.position.copy(c);
      g.add(eye);
      const ball = new Mesh(new SphereGeometry(EYE.r, 40, 28), ballMat);
      ball.rotation.x = Math.PI / 2; // texture pole (pupil) faces forward
      eye.add(ball);
      this.eyes.push(eye);

      // Upper and lower lids: skin shells around the eyeball, the upper one carrying the lashes.
      const upper = new Group();
      upper.position.copy(c);
      g.add(upper);
      const shell = new Mesh(new SphereGeometry(EYE.r * 1.09, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), lidMat);
      shell.castShadow = true;
      upper.add(shell);
      const lashLine = new Mesh(new TorusGeometry(EYE.r * 1.1, 0.00085, 6, 32, Math.PI * 0.82), lash);
      lashLine.rotation.set(Math.PI / 2, 0, Math.PI * 0.09);
      upper.add(lashLine);
      // A flick of lashes at the outer corner.
      const flick = new Mesh(new SphereGeometry(1, 8, 6), lash);
      flick.scale.set(0.0045, 0.0009, 0.0016);
      flick.position.set(s * EYE.r * 1.02, 0.0006, EYE.r * 0.32);
      flick.rotation.z = s * 0.35;
      upper.add(flick);
      const lower = new Group();
      lower.position.copy(c);
      g.add(lower);
      const lshell = new Mesh(new SphereGeometry(EYE.r * 1.06, 32, 12, 0, Math.PI * 2, 0, Math.PI / 2), lidMat);
      lshell.rotation.x = Math.PI;
      lower.add(lshell);
      lower.rotation.x = 0.46;
      this.lids.push(upper);

      // Brow: a tapered arch.
      const ys = [1.6345, 1.6425, 1.6445, 1.6385];
      const xs = [0.011, 0.024, 0.04, 0.054];
      const pts = xs.map((bx, i) => new Vector3(s * bx, ys[i], headFront(bx, ys[i]) + 0.0012));
      const brow = new Mesh(new TubeGeometry(new CatmullRomCurve3(pts), 32, 0.0019, 6), new MeshStandardMaterial({ color: 0x2c1b12, roughness: 0.9 }));
      // Taper toward the tail: pull each ring toward its centre line.
      const bp = brow.geometry.attributes.position, curve = new CatmullRomCurve3(pts);
      for (let i = 0; i < bp.count; i++) {
        const ring = Math.floor(i / 7), u = ring / 32;
        const c = curve.getPoint(u);
        const k = (1 - 0.6 * u) * (u < 0.1 ? 0.7 + 3 * u : 1);
        bp.setXYZ(i, c.x + (bp.getX(i) - c.x) * k, c.y + (bp.getY(i) - c.y) * k * 0.8, c.z + (bp.getZ(i) - c.z) * k * 0.5);
      }
      brow.geometry.computeVertexNormals();
      // Pivot at the middle of the brow so raising and knitting it stays on the face.
      const mid = pts[1].clone().lerp(pts[2], 0.5);
      const browGroup = new Group();
      browGroup.position.copy(mid);
      brow.position.sub(mid);
      browGroup.add(brow);
      browGroup.userData = { s, base: mid.clone() };
      g.add(browGroup);
      (this.brows ||= []).push(browGroup);
    }
  }

  buildMouth(g) {
    const y0 = 1.552;
    const z0 = headFront(0, y0);
    const lip = (w, h, d, y, z, curve, bow) => {
      const geo = new SphereGeometry(1, 40, 20);
      const p = geo.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i);
        let py = p.getY(i) * (1 - 0.55 * x * x); // fuller in the middle, thin at the corners
        if (bow && py > 0) py -= bow * Math.exp(-((x / 0.16) ** 2)) * py; // cupid's bow
        p.setY(i, py + curve * x * x); // corners turn up a touch
        p.setZ(i, p.getZ(i) * (1 - 0.35 * x * x));
      }
      geo.computeVertexNormals();
      const m = this.add(new Mesh(geo, this.lip), g);
      m.scale.set(w, h, d);
      m.position.set(0, y, z);
      return m;
    };
    this.upperLip = lip(0.0205, 0.0046, 0.0075, y0 + 0.0042, z0 - 0.0035, 0.22, 0.45);
    this.lowerLip = lip(0.0182, 0.0058, 0.0082, y0 - 0.0045, z0 - 0.0045, 0.26, 0);
    const line = this.add(new Mesh(new SphereGeometry(1, 24, 8), this.dark), g, false);
    line.scale.set(0.0195, 0.0007, 0.0062);
    line.position.set(0, y0 + 0.0002, z0 - 0.0035);
  }

  buildEars(g) {
    for (const s of [1, -1]) {
      const sec = headSection(1.598);
      const ear = this.add(new Mesh(new SphereGeometry(1, 24, 16), this.skin), g);
      ear.scale.set(0.0085, 0.024, 0.016);
      ear.position.set(s * (sec.w - 0.002), 1.598, sec.s - 0.012);
      ear.rotation.set(0.12, s * -0.35, 0);
      const inner = this.add(new Mesh(new SphereGeometry(1, 16, 12), new MeshStandardMaterial({ color: 0x8e5540, roughness: 0.7 })), g, false);
      inner.scale.set(0.004, 0.015, 0.009);
      inner.position.set(s * (sec.w + 0.0045), 1.6, sec.s - 0.011);
      inner.rotation.copy(ear.rotation);
      const stud = this.add(new Mesh(new SphereGeometry(0.0026, 16, 12), this.gold), g);
      stud.position.set(s * (sec.w + 0.004), 1.579, sec.s - 0.008);
    }
  }

  buildHair(g) {
    // Hairline: angle from the front (0) to the back (pi) -> height.
    const T = [[0, 1.676], [0.45, 1.664], [0.85, 1.64], [1.25, 1.628], [1.55, 1.616], [1.85, 1.585], [2.3, 1.55], [Math.PI, 1.528]];
    const hairline = (a) => {
      const f = Math.abs(a);
      for (let i = 1; i < T.length; i++) if (f <= T[i][0]) {
        const u = (f - T[i - 1][0]) / (T[i][0] - T[i - 1][0]);
        return T[i - 1][1] + (T[i][1] - T[i - 1][1]) * smoothstep(0, 1, u);
      }
      return T[T.length - 1][1];
    };
    const geo = sweptGeometry((a, y) => {
      const sec = headSection(y);
      const cut = hairline(a);
      const lift = 0.005 + 0.007 * smoothstep(1.6, 1.71, y); // volume on top
      if (y < cut) {
        const p = sectionPoint(headSection(cut), a, cut, -0.0015, faceDisp);
        return [p[0], cut - 0.0005, p[2]];
      }
      // Hair lies flat right at the hairline, fuller above it, and closes smoothly on top.
      const grow = lift * smoothstep(cut, cut + 0.012, y) * Math.min(1, sec.w / 0.045);
      const p = sectionPoint(sec, a, y, grow, faceDisp);
      p[1] += 0.006 * smoothstep(1.64, HEAD_Y[1], y);
      return p;
    }, 1.5, HEAD_Y[1], 160, 192);
    // Strands run from the hairline back to the bun: rotate UVs so v runs front-to-back.
    const uv = geo.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 6, uv.getY(i));
    this.add(new Mesh(geo, this.hair), g);

    // Low bun at the back, with a band.
    const back = headSection(1.585);
    const bun = this.add(new Mesh(new SphereGeometry(1, 40, 28), this.hair), g);
    bun.scale.set(0.04, 0.036, 0.03);
    bun.position.set(0, 1.585, back.s - back.db - 0.018);
    const band = this.add(new Mesh(new TorusGeometry(0.024, 0.004, 8, 32), this.hair), g);
    band.position.set(0, 1.586, back.s - back.db + 0.006);
  }

  // ---- Arms and hands ---------------------------------------------------------------------------------

  buildArm() {
    const sleeve = new Tube(34, 28, this.top);
    const wrist = new Tube(6, 20, this.skin);
    this.scene.add(sleeve.mesh, wrist.mesh);
    const cuff = this.add(new Mesh(new TorusGeometry(0.0255, 0.0045, 10, 28), this.top));
    return { sleeve, wrist, cuff };
  }

  // Palm: a rounded, tapered block, slightly cupped, with a thumb pad. Built once in the
  // right hand's frame; the left hand uses a mirrored copy.
  palmGeometry() {
    const S = HAND_SCALE;
    const geo = new SphereGeometry(1, 40, 28);
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const ux = p.getX(i), uy = p.getY(i), uz = p.getZ(i);
      const y = 0.045 + 0.047 * uy;
      const t = smoothstep(0, 0.09, y);
      const hw = 0.026 + 0.0145 * t;
      const hz = 0.0105 + 0.0025 * t;
      let x = hw * Math.sign(ux) * Math.pow(Math.abs(ux), 0.55);
      let z = hz * Math.sign(uz) * Math.pow(Math.abs(uz), 0.75);
      if (uz > 0) {
        z += 0.0065 * Math.exp(-(((x - 0.017) / 0.013) ** 2 + ((y - 0.026) / 0.02) ** 2)) * uz; // thumb pad
        z += 0.0035 * Math.exp(-(((x + 0.02) / 0.012) ** 2 + ((y - 0.04) / 0.025) ** 2)) * uz; // outer pad
        z -= 0.0025 * Math.exp(-((x / 0.015) ** 2 + ((y - 0.05) / 0.02) ** 2)) * uz; // hollow
      } else {
        z -= 0.002 * (1 - (x / hw) ** 2); // back of the hand arches
      }
      p.setXYZ(i, x * S, y * S, z * S);
    }
    geo.computeVertexNormals();
    return geo;
  }

  buildHand(side) {
    this.palmGeo ||= this.palmGeometry();
    const palm = this.add(new Mesh(this.palmGeo, this.skin));
    if (side === "L") palm.scale.x = -1;
    const h = { palm, fingers: {} };
    for (const n of [...FINGERS, "thumb"]) {
      const r = FINGER_RADIUS[n];
      const segs = n === "thumb" ? 2 : 3;
      const rad = (i) => r * (n === "thumb" ? [1.35, 1.02, 0.86][i] : [1.02, 0.94, 0.86, 0.78][i]);
      h.fingers[n] = {
        rods: Array.from({ length: segs }, (_, i) => this.add(new Mesh(new CylinderGeometry(rad(i + 1), rad(i), 1, 18, 1, true), this.skin))),
        joints: Array.from({ length: segs + 1 }, (_, i) => this.add(new Mesh(new SphereGeometry(rad(i), 18, 14), this.skin))),
        nail: this.add(new Mesh(new SphereGeometry(1, 16, 10), this.nail), this.scene, false),
        r: rad(segs),
      };
    }
    return h;
  }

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
    h.palm.position.copy(V(pose.pos));
    h.palm.quaternion.copy(q);
    const mirror = pose.side === "L" ? -1 : 1;
    const dirW = (v) => V(quatRotate(pose.q, [v[0] * mirror, v[1], v[2]]));
    for (const n of [...FINGERS, "thumb"]) {
      const chain = pts[n].map((p) => V(handWorldPoint(pose, p)));
      const f = h.fingers[n];
      f.joints.forEach((j, i) => j.position.copy(chain[i]));
      f.rods.forEach((r, i) => this.placeRod(r, chain[i], chain[i + 1]));
      // Nail on the back of the last segment.
      const a = chain[chain.length - 2], b = chain[chain.length - 1];
      const dir = new Vector3().subVectors(b, a).normalize();
      let back;
      if (n === "thumb") {
        const mid = chain[0].clone().lerp(chain[2], 0.5);
        back = new Vector3().subVectors(chain[1], mid);
        back.addScaledVector(dir, -back.dot(dir));
        if (back.lengthSq() < 1e-8) back = dirW([0.6, -0.2, -0.8]);
        back.addScaledVector(dir, -back.dot(dir)).normalize();
      } else {
        back = new Vector3().crossVectors(dir, dirW(pts.bend[n])).multiplyScalar(mirror).normalize();
      }
      const len = a.distanceTo(b);
      f.nail.position.copy(a).lerp(b, 0.62).addScaledVector(back, f.r * 0.72);
      const m = new Quaternion().setFromUnitVectors(UP, dir);
      // Turn the nail so its flat side faces `back`.
      const zNow = new Vector3(0, 0, 1).applyQuaternion(m);
      const twist = new Quaternion().setFromUnitVectors(zNow, back);
      f.nail.quaternion.copy(twist.multiply(m));
      f.nail.scale.set(f.r * 0.78, len * 0.42, f.r * 0.32);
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
      if (E.z < 0.12) s -= 12 * Math.max(0, 0.165 - o);
      s -= 6 * Math.max(0, o - 0.29);
      s -= 5 * Math.max(0, -0.08 - E.z);
      if (prev) s -= 3 * E.distanceTo(prev);
      if (s > bestScore) { bestScore = s; best = E; }
    }
    return best;
  }

  poseArm(side, pose) {
    const arm = this.arms[side];
    const S = new Vector3(side === "R" ? -SHOULDER[0] : SHOULDER[0], SHOULDER[1], SHOULDER[2]);
    const wrist = V(pose.pos);
    const q = new Quaternion(pose.q[0], pose.q[1], pose.q[2], pose.q[3]);
    const handY = new Vector3(0, 1, 0).applyQuaternion(q);
    let E = this.solveElbow(side, S, wrist, handY);
    const prev = this.prevElbow[side];
    if (prev) E = prev.clone().lerp(E, 0.5);
    E = S.clone().add(new Vector3().subVectors(E, S).setLength(UPPER_ARM));
    this.prevElbow[side] = E.clone();
    const reach = E.clone().add(new Vector3().subVectors(wrist, E).setLength(Math.min(FOREARM, E.distanceTo(wrist))));

    // Centre line: shoulder -> rounded elbow -> sleeve end.
    const cuffAt = E.clone().lerp(reach, 0.86);
    const r = 0.035;
    const A = E.clone().addScaledVector(new Vector3().subVectors(S, E).normalize(), r);
    const B = E.clone().addScaledVector(new Vector3().subVectors(cuffAt, E).normalize(), r);
    const centers = [], radii = [];
    const n1 = 14, n2 = 6, n3 = 14;
    const radius = (t) => {
      // t: 0 shoulder .. 1 cuff (by segment), shaped like an arm.
      if (t < 0.5) return 0.041 - 0.006 * smoothstep(0, 0.5, t) + 0.002 * Math.sin(Math.PI * t * 2);
      return 0.0335 + 0.0025 * Math.sin(Math.PI * Math.min((t - 0.5) * 2.6, 1)) - 0.007 * smoothstep(0.62, 1, t);
    };
    for (let i = 0; i < n1; i++) { centers.push(S.clone().lerp(A, i / n1)); radii.push(radius((i / n1) * 0.45)); }
    for (let i = 0; i < n2; i++) {
      const u = i / n2;
      const p = A.clone().multiplyScalar((1 - u) ** 2).addScaledVector(E, 2 * u * (1 - u)).addScaledVector(B, u * u);
      centers.push(p);
      radii.push(radius(0.45 + 0.1 * u));
    }
    for (let i = 0; i < n3; i++) { const u = i / (n3 - 1); centers.push(B.clone().lerp(cuffAt, u)); radii.push(radius(0.55 + 0.45 * u)); }
    arm.sleeve.update(centers, radii);

    const dir = new Vector3().subVectors(cuffAt, E).normalize();
    arm.cuff.position.copy(cuffAt);
    arm.cuff.quaternion.setFromUnitVectors(new Vector3(0, 0, 1), dir);
    const wc = [], wr = [];
    for (let i = 0; i < 6; i++) {
      const u = i / 5;
      wc.push(cuffAt.clone().addScaledVector(dir, -0.02).lerp(wrist.clone().addScaledVector(handY, 0.006), u));
      wr.push(0.0215 - 0.004 * u);
    }
    arm.wrist.update(wc, wr);
  }

  setPose(pose) {
    for (const side of ["R", "L"]) {
      this.poseArm(side, pose[side]);
      this.poseHand(this.hands[side], pose[side]);
    }
  }

  // brows: -1 (furrowed, wh-question) .. 1 (raised, yes/no question); nod/shake/tilt: radians.
  setFace(f) {
    Object.assign(this.face, f);
  }

  render(dt, time) {
    const f = this.face;
    this.head.rotation.set(f.nod + f.tilt, f.shake, 0);
    for (const b of this.brows) {
      const { base, s } = b.userData;
      b.position.set(base.x - s * (f.brows < 0 ? -f.brows * 0.0015 : 0), base.y + f.brows * 0.004, base.z);
      b.rotation.z = s * (f.brows < 0 ? -f.brows * 0.14 : -f.brows * 0.05);
    }
    // Blinks and small eye movements.
    if (time > this.blink.next) { this.blink.t = 0; this.blink.next = time + 2.2 + Math.random() * 3.2; }
    let close = 0;
    if (this.blink.t >= 0) {
      this.blink.t += dt;
      close = 1 - Math.abs(1 - this.blink.t / 0.075);
      if (this.blink.t > 0.15) { this.blink.t = -1; close = 0; }
    }
    const raise = Math.max(f.brows, 0) * 0.12;
    for (const lid of this.lids) lid.rotation.x = -0.34 - raise + Math.max(close, 0) * 1.15;
    if (time > this.gaze.next) {
      this.gaze.tx = (Math.random() - 0.5) * 0.12;
      this.gaze.ty = (Math.random() - 0.5) * 0.06;
      this.gaze.next = time + 1.2 + Math.random() * 2.5;
    }
    this.gaze.x += (this.gaze.tx - this.gaze.x) * Math.min(1, dt * 20);
    this.gaze.y += (this.gaze.ty - this.gaze.y) * Math.min(1, dt * 20);
    for (const e of this.eyes) e.rotation.set(-this.gaze.y, this.gaze.x, 0);
    // Breathing.
    const breath = Math.sin(time * 1.6) * 0.004;
    this.torso.scale.set(1 + breath * 0.5, 1, 1 + breath);
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  }
}
