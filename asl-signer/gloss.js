// English sentence -> ASL gloss: the sequence of signs to perform.
//
// This is a small rule-based approximation of ASL word order, not a full translation:
//  - common phrases map to their ASL equivalents (THANK-YOU, NICE MEET YOU, I-LOVE-YOU)
//  - articles, forms of "to be", auxiliary "do" and filler words are dropped
//  - time words (yesterday, today, tomorrow) move to the front
//  - in a wh-question the question word moves to the end: "what is your name" -> YOUR NAME WHAT
//  - words without a sign in the dictionary are fingerspelled; numbers use number signs
// It also marks the sentence type so the avatar can show the matching facial grammar
// (eyebrows down for wh-questions, up for yes/no questions).

import { SIGNS } from "./signs.js";

const CONTRACTIONS = {
  "i'm": "i am", "you're": "you are", "we're": "we are", "they're": "they are", "he's": "he is",
  "she's": "she is", "it's": "it is", "that's": "that is", "what's": "what is", "where's": "where is",
  "who's": "who is", "how's": "how is", "when's": "when is", "there's": "there is", "here's": "here is",
  "don't": "do not", "doesn't": "does not", "didn't": "did not", "isn't": "is not", "aren't": "are not",
  "wasn't": "was not", "weren't": "were not", "can't": "cant", "cannot": "cant", "won't": "will not",
  "wouldn't": "would not", "shouldn't": "should not", "couldn't": "could not", "haven't": "have not",
  "hasn't": "has not", "i'll": "i will", "you'll": "you will", "we'll": "we will", "i've": "i have",
  "you've": "you have", "we've": "we have", "i'd": "i would", "let's": "let us", "gonna": "going to",
  "wanna": "want to", "gotta": "have to",
};

// Multi-word phrases, longest first after sorting. Values are gloss lists.
const PHRASES = {
  "thank you very much": ["THANK-YOU"],
  "thank you so much": ["THANK-YOU"],
  "thank you": ["THANK-YOU"],
  "i love you": ["ILY"],
  "love you": ["ILY"],
  "nice to meet you": ["NICE", "MEET", "YOU"],
  "good to meet you": ["NICE", "MEET", "YOU"],
  "pleased to meet you": ["NICE", "MEET", "YOU"],
  "how are you": ["HOW", "YOU"],
  "how are you doing": ["HOW", "YOU"],
  "see you later": ["SEE", "YOU", "LATER"],
  "see you tomorrow": ["SEE", "YOU", "TOMORROW"],
  "excuse me": ["EXCUSE-ME"],
  "do not know": ["DONT-KNOW"],
  "good morning": ["GOOD", "MORNING"],
  "good night": ["GOOD", "NIGHT"],
  "sign language": ["SIGN"],
  "american sign language": ["#ASL"],
  "all done": ["FINISH"],
  "i am sorry": ["SORRY"],
  "what time is it": ["TIME", "WHAT"],
  "what is up": ["WHAT", "UP"],
};
const PHRASE_LIST = Object.keys(PHRASES).map((p) => p.split(" ")).sort((a, b) => b.length - a.length);

// Word -> sign key, for words whose sign is named differently.
const WORDS = {
  hi: "HELLO", hey: "HELLO", hello: "HELLO", bye: "GOODBYE", goodbye: "GOODBYE",
  thanks: "THANK-YOU", thank: "THANK-YOU", sorry: "SORRY", please: "PLEASE",
  yes: "YES", yeah: "YES", yep: "YES", no: "NO", nope: "NO",
  i: "ME", me: "ME", myself: "ME", my: "MY", mine: "MY", you: "YOU", yourself: "YOU", your: "YOUR", yours: "YOUR",
  we: "WE", us: "WE", our: "OUR", ours: "OUR", he: "HE/SHE", she: "HE/SHE", him: "HE/SHE", her: "HE/SHE", it: "HE/SHE",
  his: "HIS", hers: "HIS", its: "HIS", they: "THEY", them: "THEY", their: "THEY", theirs: "THEY",
  there: "THERE", here: "HERE",
  name: "NAME", names: "NAME", named: "NAME", called: "NAME",
  what: "WHAT", where: "WHERE", who: "WHO", whom: "WHO", why: "WHY", how: "HOW", when: "WHEN", which: "WHICH",
  good: "GOOD", great: "GOOD", well: "GOOD", bad: "BAD", fine: "FINE", okay: "#OK", ok: "#OK",
  love: "LOVE", like: "LIKE", want: "WANT", need: "NEED", help: "HELP",
  eat: "EAT", ate: "EAT", eaten: "EAT", food: "EAT", drink: "DRINK", drank: "DRINK", water: "WATER",
  more: "MORE", finish: "FINISH", finished: "FINISH", done: "FINISH", nice: "NICE", meet: "MEET", met: "MEET",
  happy: "HAPPY", glad: "HAPPY", sad: "SAD", go: "GO", going: "GO", went: "GO", goes: "GO", gone: "GO",
  come: "COME", came: "COME", coming: "COME", home: "HOME", house: "HOUSE", work: "WORK", job: "WORK",
  school: "SCHOOL", class: "SCHOOL", friend: "FRIEND", family: "FAMILY",
  mother: "MOTHER", mom: "MOTHER", mommy: "MOTHER", mum: "MOTHER", father: "FATHER", dad: "FATHER", daddy: "FATHER",
  now: "NOW", today: "NOW DAY", tonight: "NOW NIGHT", tomorrow: "TOMORROW", yesterday: "YESTERDAY",
  day: "DAY", night: "NIGHT", morning: "MORNING", time: "TIME", later: "LATER", again: "AGAIN",
  understand: "UNDERSTAND", understood: "UNDERSTAND", know: "KNOW", knew: "KNOW", think: "THINK", thought: "THINK",
  see: "SEE", saw: "SEE", seen: "SEE", look: "LOOK", watch: "LOOK", learn: "LEARN", learning: "LEARN", study: "LEARN",
  sign: "SIGN", signing: "SIGN", deaf: "DEAF", hearing: "HEARING",
  bathroom: "BATHROOM", restroom: "BATHROOM", toilet: "BATHROOM",
  stop: "STOP", wait: "WAIT", slow: "SLOW", slowly: "SLOW", hungry: "HUNGRY", thirsty: "THIRSTY",
  tired: "TIRED", sleepy: "TIRED", sick: "SICK", ill: "SICK", hot: "HOT", cold: "COLD",
  dog: "DOG", cat: "CAT", book: "BOOK", money: "MONEY", welcome: "WELCOME", play: "PLAY",
  beautiful: "BEAUTIFUL", pretty: "BEAUTIFUL", can: "CAN", could: "CAN", cant: "CANT",
  not: "NOT", never: "NOT", will: "WILL", would: "WILL", shall: "WILL", have: "HAVE", has: "HAVE", had: "HAVE",
  feel: "FEEL", felt: "FEEL", maybe: "MAYBE", perhaps: "MAYBE", but: "BUT", with: "WITH", for: "FOR",
  get: "GET", got: "GET", give: "GIVE", gave: "GIVE", hurt: "HURT", pain: "HURT", wrong: "WRONG",
  car: "CAR", drive: "CAR", asl: "#ASL",
};

const DROP = new Set([
  "a", "an", "the", "am", "is", "are", "was", "were", "be", "been", "being", "to", "of", "do", "does", "did",
  "very", "so", "really", "just", "um", "uh", "and", "that", "this", "at", "in", "on", "should", "let",
  "too", "also", "much", "oh", "hmm", "um",
]);

const NUMBERS = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
const TIME_WORDS = new Set(["yesterday", "today", "tomorrow", "tonight"]);
const SUBJECTS = new Set(["you", "i", "we", "they", "he", "she", "it", "the", "your", "my", "this", "that", "there"]);
const WH = new Set(["what", "where", "who", "whom", "why", "how", "when", "which"]);
const YN_START = new Set(["do", "does", "did", "are", "is", "am", "can", "could", "will", "would", "have", "has", "should", "was", "were"]);

// Strip a regular ending to find a dictionary word: "helps" -> "help", "studies" -> "study".
function lemma(w) {
  if (WORDS[w]) return w;
  const tries = [];
  if (w.endsWith("ies")) tries.push(w.slice(0, -3) + "y");
  if (w.endsWith("es")) tries.push(w.slice(0, -2));
  if (w.endsWith("s")) tries.push(w.slice(0, -1));
  if (w.endsWith("ing")) tries.push(w.slice(0, -3), w.slice(0, -3) + "e", w.slice(0, -4));
  if (w.endsWith("ed")) tries.push(w.slice(0, -2), w.slice(0, -1), w.slice(0, -3));
  if (w.endsWith("'s")) tries.push(w.slice(0, -2));
  return tries.find((t) => WORDS[t]) || null;
}

// Gloss tokens: { gloss, kind: "sign" | "spell" | "number", source }.
export function translate(text) {
  const raw = text.trim();
  const isQuestionMark = /\?\s*$/.test(raw);
  let words = raw
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .replace(/[^a-z0-9' -]+/g, " ")
    .split(/\s+/)
    .filter(Boolean)
    .flatMap((w) => (CONTRACTIONS[w] || w).split(" "))
    .map((w) => w.replace(/^'+|'+$/g, ""))
    .filter(Boolean);

  const first = words[0] || "";
  const hasWh = words.some((w) => WH.has(w));
  let type = "statement";
  if (WH.has(first) || (isQuestionMark && hasWh)) type = "wh";
  else if ((YN_START.has(first) && SUBJECTS.has(words[1])) || isQuestionMark) type = "yn";

  const tokens = [];
  for (let i = 0; i < words.length; ) {
    const phrase = PHRASE_LIST.find((p) => p.every((w, k) => words[i + k] === w));
    if (phrase) {
      const src = phrase.join(" ");
      for (const g of PHRASES[src]) tokens.push(g.startsWith("#") ? spellTok(g.slice(1), src) : { gloss: g, kind: "sign", source: src, phrase: true });
      i += phrase.length;
      continue;
    }
    const w = words[i++];
    if (/^\d+$/.test(w)) {
      const n = parseInt(w, 10);
      if (n <= 10) tokens.push({ gloss: String(n), kind: "number", source: w, value: n });
      else for (const d of w) tokens.push({ gloss: d, kind: "number", source: w, value: +d });
      continue;
    }
    if (w in NUMBERS) {
      tokens.push({ gloss: String(NUMBERS[w]), kind: "number", source: w, value: NUMBERS[w] });
      continue;
    }
    // In questions ("what time is it", "is it hot"), "it" is just grammar.
    if (w === "it" && type !== "statement") continue;
    if (DROP.has(w)) continue;
    const key = lemma(w);
    if (key) {
      for (const g of WORDS[key].split(" ")) {
        tokens.push(g.startsWith("#") ? spellTok(g.slice(1), w) : { gloss: g, kind: "sign", source: w, time: TIME_WORDS.has(key) });
      }
    } else {
      const letters = w.replace(/[^a-z]/g, "");
      if (letters) tokens.push(spellTok(letters.toUpperCase(), w));
    }
  }

  // Time first.
  const time = tokens.filter((t) => t.time);
  let ordered = time.length && tokens.indexOf(time[0]) > 0 ? [...time, ...tokens.filter((t) => !time.includes(t))] : tokens;

  // Wh-word last, unless it is part of a fixed phrase (HOW YOU).
  if (type === "wh") {
    const whIdx = ordered.findIndex((t) => ["WHAT", "WHERE", "WHO", "WHY", "HOW", "WHEN", "WHICH"].includes(t.gloss) && !t.phrase);
    if (whIdx >= 0 && whIdx < ordered.length - 1) {
      const [wh] = ordered.splice(whIdx, 1);
      ordered = [...ordered, wh];
    }
  }

  // Collapse immediate repeats (e.g. "I ... me" from contractions) and empty results.
  ordered = ordered.filter((t, i) => !(i && t.kind === "sign" && t.gloss === ordered[i - 1].gloss && t.gloss !== "NOW"));
  return { type, tokens: ordered };
}

function spellTok(word, source) {
  return { gloss: word, kind: "spell", source };
}

export function glossText({ type, tokens }) {
  const s = tokens.map((t) => (t.kind === "spell" ? "fs-" + t.gloss : t.gloss)).join(" ");
  return type === "statement" ? s : s + "?";
}

export const DICTIONARY = Object.keys(SIGNS).sort();
