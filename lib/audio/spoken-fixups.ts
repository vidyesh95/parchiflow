/**
 * Spoken-text fixups for live speech recognition (pure, no React, no network).
 *
 * (a) Recognisers sometimes write the doctor's ENGLISH in Devanagari once the patient has spoken
 *     Marathi ("डायग्नोसिस व्हायरल फीवर"). Downstream code only understands English in Latin letters, so
 *     such lines are rewritten to Latin. Real Marathi/Hindi lines are left alone.
 * (b) "Tap Dolo 650" is a mis-hearing of "Tab Dolo 650"; fixed only when a drug follows.
 */
import { matchDrug } from "@/lib/clinical/drug-matcher";

export interface SpokenFix {
  text: string;
  lang?: "en-IN";
  changed: boolean;
}

/* ------------------------------------------------------------------ */
/* Normalisation + curated map                                         */
/* ------------------------------------------------------------------ */

/** NFC, drop nukta and ZWJ/ZWNJ, then fold i/u length and chandrabindu so spelling variants share a key. */
function normKey(s: string): string {
  return s
    .normalize("NFC")
    .replace(/[़‌‍]/g, "")
    .replace(/ी/g, "ि") // ी -> ि
    .replace(/ू/g, "ु") // ू -> ु
    .replace(/ँ/g, "ं"); // ँ -> ं
}

const EN_DEVA_RAW: Record<string, string> = {
  // Diagnosis / clinical
  डायग्नोसिस: "diagnosis",
  डायग्नोसीस: "diagnosis",
  प्रोव्हिजनल: "provisional",
  प्रोविजनल: "provisional",
  व्हायरल: "viral",
  वायरल: "viral",
  फीवर: "fever",
  फिवर: "fever",
  फीव्हर: "fever",
  सस्पेक्टेड: "suspected",
  सस्पेक्टड: "suspected",
  डेंग्यू: "dengue",
  डेंगू: "dengue",
  डेंगी: "dengue",
  मलेरिया: "malaria",
  टायफॉइड: "typhoid",
  टायफॉईड: "typhoid",
  इन्फेक्शन: "infection",
  फॅरिन्जायटिस: "pharyngitis",
  // Forms
  टॅब: "Tab",
  टैब: "Tab",
  टॅबलेट: "Tablet",
  टॅब्लेट: "Tablet",
  टेबलेट: "Tablet",
  टेबलेट्स: "Tablets",
  टैबलेट: "Tablet",
  टॅप: "Tab",
  टेब: "Tab",
  कॅप: "Cap",
  कॅप्सूल: "Capsule",
  कॅप्सुल: "Capsule",
  सिरप: "Syrup",
  सीरप: "Syrup",
  इंजेक्शन: "Injection",
  ड्रॉप्स: "drops",
  ड्रॉप: "drop",
  // Frequencies
  ओडी: "OD",
  बीडी: "BD",
  टीडीएस: "TDS",
  एसओएस: "SOS",
  एचएस: "HS",
  // Duration / timing
  फॉर: "for",
  डेज: "days",
  डेझ: "days",
  डे: "day",
  वीक: "week",
  वीक्स: "weeks",
  आफ्टर: "after",
  बिफोर: "before",
  फूड: "food",
  फुड: "food",
  मील: "meal",
  मॉर्निंग: "morning",
  नाईट: "night",
  नाइट: "night",
  वन्स: "once",
  ट्वाइस: "twice",
  थ्राइस: "thrice",
  टाइम्स: "times",
  // Units
  मिलीग्राम: "mg",
  एमजी: "mg",
  एमएल: "ml",
  // Advice / labs
  ॲडव्हाइस: "advise",
  ॲडवाइस: "advise",
  एडवाइस: "advise",
  अ‍ॅडव्हाइस: "advise",
  सीबीसी: "CBC",
  एनएस1: "NS1",
  एनएस१: "NS1",
  एनएस: "NS",
  वन: "one",
  टेस्ट: "test",
  टेस्ट्स: "tests",
  प्लेटलेट: "platelet",
  काउंट: "count",
  प्रिस्क्रिप्शन: "prescription",
  प्रेस्क्रिप्शन: "prescription",
  // Doctor talk
  राइट: "write",
  रायट: "write",
  डन: "done",
  यस: "yes",
  नो: "no",
  ओके: "okay",
  इट: "it",
  रिप्लेस: "replace",
  कीप: "keep",
  कन्फर्म: "confirm",
  नेक्स्ट: "next",
  पेशंट: "patient",
  ड्रिंक: "drink",
  प्लेंटी: "plenty",
  वॉटर: "water",
  फ्लुइड्स: "fluids",
  टेक: "take",
  रेस्ट: "rest",
  कम: "come",
  बॅक: "back",
  अव्हॉइड: "avoid",
  ऑइली: "oily",
  स्पायसी: "spicy",
  इफ: "if",
  पर्सिस्ट्स: "persists",
  अँड: "and",
  ॲण्ड: "and",
  द: "the",
  इज: "is",
  ऑफ: "of",
  विथ: "with",
  एनी: "any",
  यू: "you",
  हॅव: "have",
  डू: "do",
  ऑर: "or",
  ब्लीडिंग: "bleeding",
  गम्स: "gums",
  रॅश: "rash",
  बॉडी: "body",
  हेडेक: "headache",
  पेन: "pain",
  बिहाइंड: "behind",
  आइज: "eyes",
  हाऊ: "how",
  मेनी: "many",
  सिन्स: "since",
  लाइन: "line",
  टू: "to",
  // Number words stay words; the downstream parser handles them
  थ्री: "three",
};

/** Weak tokens: rewritten when a line is converted, but never counted as English evidence. */
const WEAK_RAW: Record<string, string> = {
  ए: "a",
  अ: "a",
};

/** Neutral tokens (common in normal speech too): rewritten when converting, counted as neither. */
const NEUTRAL_RAW: Record<string, string> = {
  डॉक्टर: "Doctor",
};

function buildMap(raw: Record<string, string>): Map<string, string> {
  const m = new Map<string, string>();
  for (const [k, v] of Object.entries(raw)) m.set(normKey(k), v);
  return m;
}

const EN_DEVA = buildMap(EN_DEVA_RAW);
const WEAK = buildMap(WEAK_RAW);
const NEUTRAL = buildMap(NEUTRAL_RAW);

/* ------------------------------------------------------------------ */
/* Romaniser                                                           */
/* ------------------------------------------------------------------ */

const CONS: Record<string, string> = {
  क: "k",
  ख: "kh",
  ग: "g",
  घ: "gh",
  ङ: "n",
  च: "ch",
  छ: "chh",
  ज: "j",
  झ: "jh",
  ञ: "n",
  ट: "t",
  ठ: "th",
  ड: "d",
  ढ: "dh",
  ण: "n",
  त: "t",
  थ: "th",
  द: "d",
  ध: "dh",
  न: "n",
  प: "p",
  फ: "f",
  ब: "b",
  भ: "bh",
  म: "m",
  य: "y",
  र: "r",
  ल: "l",
  व: "v",
  श: "sh",
  ष: "sh",
  स: "s",
  ह: "h",
  ळ: "l",
};
const INDEP: Record<string, string> = {
  अ: "a",
  आ: "aa",
  इ: "i",
  ई: "ee",
  उ: "u",
  ऊ: "oo",
  ए: "e",
  ऐ: "ai",
  ओ: "o",
  औ: "au",
  ऍ: "a",
  ॲ: "a",
  ऑ: "o",
};
const MATRA: Record<string, string> = {
  "ा": "a",
  "ि": "i",
  "ी": "i",
  "ु": "u",
  "ू": "u",
  "े": "e",
  "ै": "ai",
  "ो": "o",
  "ौ": "au",
  "ॅ": "a",
  "ॉ": "o",
  "ृ": "ri",
};
const VIRAMA = "्";

function romanise(token: string): string {
  const s = normKey(token);
  let out = "";
  for (let i = 0; i < s.length; i++) {
    const ch = s.charAt(i);
    const c = CONS[ch];
    if (c !== undefined) {
      out += c;
      const next = s.charAt(i + 1);
      const last = i === s.length - 1;
      if (!last && next !== VIRAMA && MATRA[next] === undefined) out += "a";
      continue;
    }
    const v = INDEP[ch];
    if (v !== undefined) {
      out += v;
      continue;
    }
    const m = MATRA[ch];
    if (m !== undefined) {
      out += m;
      continue;
    }
    if (ch === "ं") out += "n";
    else if (ch === "ः") out += "h";
    else if (ch >= "०" && ch <= "९") out += String(ch.charCodeAt(0) - 0x0966);
    // virama and anything else: nothing
  }
  return out.toLowerCase();
}

/* ------------------------------------------------------------------ */
/* Drug lookup                                                         */
/* ------------------------------------------------------------------ */

type DrugHit = { brand: string; matchedBy: string; confidence: number } | null;
const drugCache = new Map<string, DrugHit>();

function lookupDrug(roman: string): DrugHit {
  if (roman.length < 3) return null;
  const cached = drugCache.get(roman);
  if (cached !== undefined) return cached;
  const r = matchDrug(roman);
  const hit: DrugHit = r.drug
    ? {
        brand: r.drug.brand.replace(/\s+\d.*$/, ""),
        matchedBy: r.matchedBy,
        confidence: r.confidence,
      }
    : null;
  if (drugCache.size > 500) drugCache.clear();
  drugCache.set(roman, hit);
  return hit;
}

function strictDrug(roman: string): { brand: string; matchedBy: string } | null {
  const h = lookupDrug(roman);
  if (!h || h.confidence < 0.9 || h.matchedBy === "fuzzy") return null;
  return h;
}

/* ------------------------------------------------------------------ */
/* Tokeniser                                                           */
/* ------------------------------------------------------------------ */

const DEVA_CLASS = "\\u0900-\\u0963\\u0971-\\u097F\\u200C\\u200D";
const TOKEN_RE = new RegExp(`([${DEVA_CLASS}]+)|([A-Za-z]+)|([0-9]+)`, "g");
const HAS_DEVA = /[ऀ-ॿ]/;
const HAS_TAP = /\btap\b/i;
const DEVA_DIGITS_ONLY = /^[०-९]+$/;

type Kind = "deva" | "latin" | "digit" | "sep";
interface Tok {
  kind: Kind;
  text: string;
}

function tokenise(text: string): Tok[] {
  const toks: Tok[] = [];
  let last = 0;
  for (const m of text.matchAll(TOKEN_RE)) {
    const idx = m.index ?? 0;
    if (idx > last) toks.push({ kind: "sep", text: text.slice(last, idx) });
    const kind: Kind = m[1] !== undefined ? "deva" : m[2] !== undefined ? "latin" : "digit";
    toks.push({ kind, text: m[0] });
    last = idx + m[0].length;
  }
  if (last < text.length) toks.push({ kind: "sep", text: text.slice(last) });
  return toks;
}

/* ------------------------------------------------------------------ */
/* (a) English-in-Devanagari                                           */
/* ------------------------------------------------------------------ */

function convertDevanagari(text: string): string | null {
  const toks = tokenise(text);
  let english = 0;
  let native = 0;
  const out: string[] = [];

  for (const t of toks) {
    if (t.kind === "sep") {
      out.push(t.text.replace(/।/g, ".").replace(/॥/g, "."));
      continue;
    }
    if (t.kind === "latin") {
      english++;
      out.push(t.text);
      continue;
    }
    if (t.kind === "digit") {
      out.push(t.text);
      continue;
    }
    // Devanagari token
    if (DEVA_DIGITS_ONLY.test(t.text)) {
      out.push(t.text.replace(/[०-९]/g, (d) => String(d.charCodeAt(0) - 0x0966)));
      continue;
    }
    const key = normKey(t.text);
    const en = EN_DEVA.get(key);
    if (en !== undefined) {
      english++;
      out.push(en);
      continue;
    }
    const neutral = NEUTRAL.get(key);
    if (neutral !== undefined) {
      out.push(neutral);
      continue;
    }
    const weak = WEAK.get(key);
    if (weak !== undefined) {
      out.push(weak);
      continue;
    }
    const roman = romanise(t.text);
    const drug = strictDrug(roman);
    if (drug) {
      english++;
      out.push(drug.matchedBy === "brand" ? drug.brand : cap(roman));
      continue;
    }
    native++;
    out.push(roman);
  }

  if (english < 2 || english / (english + native) < 0.6) return null;
  const joined = out.join("");
  const i = joined.search(/[A-Za-z]/);
  return i < 0 ? joined : joined.slice(0, i) + joined.charAt(i).toUpperCase() + joined.slice(i + 1);
}

function cap(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/* ------------------------------------------------------------------ */
/* (b) "Tap <drug>" -> "Tab <drug>"                                    */
/* ------------------------------------------------------------------ */

const TAP_BEFORE_WORD = /\btap\b(?=(\s+)([A-Za-z]+))/gi;

function fixTap(text: string): string {
  if (!HAS_TAP.test(text)) return text;
  return text.replace(TAP_BEFORE_WORD, (full: string, _ws: string, _w: string, offset: number) => {
    const rest = text.slice(offset + full.length);
    const next = /^\s+([A-Za-z]+)/.exec(rest);
    if (!next) return full;
    const word = (next[1] ?? "").toLowerCase();
    const h = lookupDrug(word);
    if (!h) return full;
    const ok =
      (h.confidence >= 0.9 && h.matchedBy !== "fuzzy") ||
      (h.matchedBy === "fuzzy" && h.confidence >= 0.85);
    return ok ? "Tab" : full;
  });
}

/* ------------------------------------------------------------------ */

export function fixSpokenText(text: string): SpokenFix {
  const hasDeva = HAS_DEVA.test(text);
  if (!hasDeva && !HAS_TAP.test(text)) return { text, changed: false };

  let cur = text;
  let lang: "en-IN" | undefined;
  if (hasDeva) {
    const converted = convertDevanagari(cur);
    if (converted !== null) {
      cur = converted;
      lang = "en-IN";
    }
  }
  const tapped = fixTap(cur);
  cur = tapped;
  const changed = cur !== text;
  return lang ? { text: cur, lang, changed } : { text: cur, changed };
}
