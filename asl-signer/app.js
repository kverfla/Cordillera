// ASL Signer: listens to spoken English, turns it into an ASL gloss and has the avatar sign it.

import { Avatar } from "./avatar.js";
import { translate, glossText, DICTIONARY } from "./gloss.js";
import { SIGNS, letterSign, numberSign, SIGN_NOTES } from "./signs.js";
import { buildTimeline, sample, restPose, resolveSign } from "./pose.js";

const $ = (s) => document.querySelector(s);
const els = {
  canvas: $("#stage"),
  mic: $("#mic"),
  micLabel: $("#mic-label"),
  form: $("#text-form"),
  input: $("#text"),
  heard: $("#heard"),
  gloss: $("#gloss"),
  caption: $("#caption"),
  status: $("#status"),
  replay: $("#replay"),
  speed: $("#speed"),
  lefty: $("#lefty"),
  resetView: $("#reset-view"),
  examples: $("#examples"),
  dict: $("#dict"),
  dictCount: $("#dict-count"),
  speechNote: $("#speech-note"),
};

const settings = { speed: 1, lefty: false, ...JSON.parse(localStorage.getItem("asl-signer") || "{}") };
const save = () => localStorage.setItem("asl-signer", JSON.stringify(settings));
els.speed.value = String(settings.speed);
els.lefty.checked = settings.lefty;

const avatar = new Avatar(els.canvas);
let current = { pose: restPose(settings.lefty) };
let player = null; // { tl, t0, items, result, chips }
let lastPlayed = null; // what Replay repeats

// ---- Building what to sign ------------------------------------------------------------------

function itemsFor(result) {
  const items = [];
  result.tokens.forEach((tok, ti) => {
    if (tok.kind === "sign") {
      const s = SIGNS[tok.gloss];
      items.push({ frames: s.f, head: s.head, token: ti, label: tok.gloss });
    } else if (tok.kind === "number") {
      items.push({ frames: numberSign(tok.value), token: ti, label: tok.gloss, lead: 0.3, hold: 0.25 });
    } else {
      [...tok.gloss].forEach((ch, li) => {
        const again = li > 0 && tok.gloss[li - 1] === ch;
        items.push({ frames: letterSign(ch, again), token: ti, letter: li, label: ch, lead: li === 0 ? 0.32 : 0.2, hold: 0.13 });
      });
    }
  });
  return items;
}

function renderCaption(result) {
  els.caption.innerHTML = "";
  const chips = result.tokens.map((tok) => {
    const chip = document.createElement("span");
    chip.className = "chip chip--" + tok.kind;
    if (tok.kind === "spell") {
      chip.title = `“${tok.source}” is fingerspelled: no sign for it in this app's dictionary`;
      chip.append(...[...tok.gloss].map((ch) => Object.assign(document.createElement("b"), { textContent: ch })));
    } else {
      chip.textContent = tok.gloss;
      chip.title = `from “${tok.source}”`;
    }
    els.caption.append(chip);
    return chip;
  });
  if (result.type !== "statement") {
    const q = document.createElement("span");
    q.className = "chip chip--nm";
    q.textContent = result.type === "wh" ? "brows down" : "brows up";
    q.title = result.type === "wh" ? "Wh-question: eyebrows lowered through the question" : "Yes/no question: eyebrows raised through the question";
    els.caption.append(q);
  }
  return chips;
}

function play(text, { record = true } = {}) {
  const result = typeof text === "string" ? translate(text) : text;
  if (!result.tokens.length) {
    setStatus("Nothing to sign in that. Try another sentence.");
    return;
  }
  lastPlayed = result;
  if (typeof text === "string" && record) {
    els.heard.textContent = text;
    els.gloss.textContent = glossText(result);
  }
  const items = itemsFor(result);
  const tl = buildTimeline(items, { speed: settings.speed, mirror: settings.lefty, from: current.pose });
  player = { tl, t0: performance.now() / 1000, items, result, chips: renderCaption(result) };
  els.replay.disabled = false;
  const spelled = result.tokens.filter((t) => t.kind === "spell").map((t) => t.source);
  setStatus(spelled.length ? `Fingerspelling ${spelled.map((w) => `“${w}”`).join(", ")}: not in the sign dictionary.` : "");
}

function playSign(key) {
  els.heard.textContent = "—";
  els.gloss.textContent = key;
  play({ type: "statement", tokens: [{ gloss: key, kind: "sign", source: key.toLowerCase() }] }, { record: false });
}

function setStatus(msg) {
  els.status.textContent = msg;
}

// ---- Animation loop ---------------------------------------------------------------------------

let lastFrame = performance.now() / 1000;
let brows = 0;
function frame() {
  const now = performance.now() / 1000;
  const dt = Math.min(now - lastFrame, 0.1);
  lastFrame = now;
  let face = { nod: 0, shake: 0, tilt: 0 };
  let targetBrows = 0;
  if (player) {
    const t = now - player.t0;
    const s = sample(player.tl, t);
    current.pose = { R: s.R, L: s.L };
    const item = player.items[s.item];
    player.chips.forEach((c, i) => c.classList.toggle("on", !!item && item.token === i));
    player.chips.forEach((c) => c.querySelectorAll("b").forEach((b) => b.classList.remove("on")));
    if (item && item.letter != null) player.chips[item.token].querySelectorAll("b")[item.letter]?.classList.add("on");
    const live = t < player.tl.duration - 0.6;
    if (live && player.result.type === "wh") { targetBrows = -1; face.tilt = 0.06; }
    if (live && player.result.type === "yn") { targetBrows = 1; face.tilt = 0.1; }
    if (item?.head) {
      const span = player.tl.spans[s.item];
      const u = (t - span.t0) / (span.t1 - span.t0);
      const env = Math.sin(Math.PI * Math.min(Math.max(u, 0), 1));
      if (item.head === "nod") face.nod = 0.09 * Math.sin(u * Math.PI * 4) * env;
      if (item.head === "shake") face.shake = 0.16 * Math.sin(u * Math.PI * 5) * env;
    }
    if (t > player.tl.duration) {
      player.chips.forEach((c) => c.classList.remove("on"));
      player = null;
    }
  } else {
    // Idle: breathe a little.
    face.tilt = 0.01 * Math.sin(now * 1.3);
  }
  brows += (targetBrows - brows) * Math.min(1, dt * 8);
  avatar.setFace({ ...face, brows });
  avatar.setPose(current.pose, dt);
  avatar.render(dt, now);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// ---- Speech ------------------------------------------------------------------------------------

const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
let rec = null;
let listening = false;

function setListening(on) {
  listening = on;
  els.mic.classList.toggle("on", on);
  els.mic.setAttribute("aria-pressed", String(on));
  els.micLabel.textContent = on ? "Listening… tap to stop" : "Tap and speak";
}

if (!SR) {
  els.mic.disabled = true;
  els.micLabel.textContent = "Speech input not available";
  els.speechNote.hidden = false;
} else {
  els.mic.addEventListener("click", () => {
    if (listening) { rec?.stop(); return; }
    rec = new SR();
    rec.lang = "en-US";
    rec.interimResults = true;
    rec.continuous = false;
    rec.maxAlternatives = 1;
    let finalText = "";
    rec.onresult = (e) => {
      let interim = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        if (r.isFinal) finalText += r[0].transcript;
        else interim += r[0].transcript;
      }
      els.heard.textContent = (finalText + interim).trim() || "…";
    };
    rec.onerror = (e) => {
      const why = {
        "not-allowed": "Microphone access was blocked. Allow it in the browser's site settings, or type instead.",
        "service-not-allowed": "This browser won't run speech recognition here. Type the sentence instead.",
        "no-speech": "Didn't hear anything. Tap the mic and try again.",
        "audio-capture": "No microphone found.",
        network: "Speech recognition needs an internet connection in this browser.",
      }[e.error];
      if (why) setStatus(why);
    };
    rec.onend = () => {
      setListening(false);
      const text = finalText.trim();
      if (text) {
        els.input.value = text;
        play(text);
      }
    };
    try {
      rec.start();
      setListening(true);
      setStatus("");
    } catch (err) {
      setStatus("Couldn't start the microphone: " + err.message);
    }
  });
}

// ---- Controls ----------------------------------------------------------------------------------

els.form.addEventListener("submit", (e) => {
  e.preventDefault();
  const text = els.input.value.trim();
  if (text) play(text);
});
els.replay.addEventListener("click", () => {
  if (lastPlayed) play(lastPlayed, { record: false });
});
els.speed.addEventListener("change", () => {
  settings.speed = parseFloat(els.speed.value);
  save();
});
els.lefty.addEventListener("change", () => {
  settings.lefty = els.lefty.checked;
  save();
  if (!player) current.pose = restPose(settings.lefty);
});
els.resetView.addEventListener("click", () => avatar.resetView());
els.examples.addEventListener("click", (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  els.input.value = b.textContent;
  play(b.textContent);
});

// Dictionary: every sign the avatar knows, tap to see it.
els.dictCount.textContent = DICTIONARY.length;
for (const key of DICTIONARY) {
  const b = document.createElement("button");
  b.type = "button";
  b.textContent = key;
  if (SIGN_NOTES[key]) b.title = SIGN_NOTES[key];
  b.addEventListener("click", () => playSign(key));
  els.dict.append(b);
}

// ?text=... signs that sentence on load (for sharing a link).
const q = new URLSearchParams(location.search).get("text");
if (q) {
  els.input.value = q;
  avatar.ready.then(() => setTimeout(() => play(q), 300));
}

// Hooks for automated checks: hold a sign at one of its frames.
window.aslDebug = {
  hold(key, frame = 0) {
    player = null;
    const keys = resolveSign(SIGNS[key]?.f || letterSign(key), settings.lefty);
    const k = keys[Math.min(frame, keys.length - 1)];
    avatar.prevElbow = { R: null, L: null };
    avatar.prevHinge = { R: null, L: null };
    current.pose = { R: k.R, L: k.L };
    return keys.length;
  },
  avatar,
};

if ("serviceWorker" in navigator && location.protocol === "https:") {
  navigator.serviceWorker.register("sw.js").catch(() => {});
}
