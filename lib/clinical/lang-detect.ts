import type { LangCode } from "./types";

/**
 * Deterministic, local language detection for clinic utterances (no network).
 * Chrome's Web Speech listens in one language at a time, so we detect from the
 * recognised TEXT: Devanagari script ratio plus Marathi / Hindi marker words in
 * both scripts (patients are often transcribed in romanised Hinglish/Marathi).
 */

export type DetectedLang = Extract<
  LangCode,
  "en-IN" | "hi-IN" | "mr-IN" | "ta-IN" | "gu-IN" | "te-IN" | "kn-IN" | "ml-IN"
>;

export interface LangDetection {
  lang: DetectedLang;
  confidence: number;
}

/** Marathi-only markers (not used in Hindi). */
const MARATHI = new Set([
  // Devanagari
  "आहे",
  "आहेत",
  "नाही",
  "मला",
  "माझ्या",
  "माझा",
  "माझी",
  "तुम्ही",
  "तुमची",
  "आणि",
  "झाला",
  "झाली",
  "झालं",
  "होतंय",
  "होतो",
  "होते",
  "दुखतंय",
  "दुखते",
  "काय",
  "पासून",
  "दिवस",
  "जळजळ",
  "अंबट",
  "पोटात",
  "येतात",
  "येते",
  "जास्त",
  "त्रास",
  "जेवण",
  "झाल्यावर",
  // Latin
  "aahe",
  "ahe",
  "aahet",
  "mala",
  "majha",
  "majhi",
  "tumhi",
  "tumchi",
  "aani",
  "ani",
  "zala",
  "zali",
  "zalyavar",
  "hotay",
  "hotoy",
  "hoto",
  "dukhtay",
  "dukhte",
  "pasun",
  "yetat",
  "yete",
  "potat",
  "jaljal",
  "ambat",
  "dhekar",
  "jast",
  "tras",
  "jevan",
  "divas",
  "kay",
  "nahiye",
]);

/**
 * Hindi / Hinglish markers (not used in Marathi). "nahi" is shared by both, so
 * it only matters when no Marathi marker is present (Marathi wins ties).
 */
const HINDI = new Set([
  // Devanagari
  "है",
  "हैं",
  "नहीं",
  "मुझे",
  "मेरा",
  "मेरी",
  "मेरे",
  "रहा",
  "रही",
  "रहे",
  "क्या",
  "आप",
  "और",
  "में",
  "गया",
  "गयी",
  "हुआ",
  "हुई",
  // Latin
  "hai",
  "hain",
  "nahi",
  "nahin",
  "mujhe",
  "mera",
  "meri",
  "mere",
  "raha",
  "rahi",
  "rahe",
  "kya",
  "aap",
  "aur",
  "mein",
  "gaya",
  "gayi",
  "hua",
  "hui",
]);

const DEVANAGARI = /[\u0900-\u097F]/g;

/** Non-Devanagari Indic scripts: the dominant script among the letters decides the language. */
const SCRIPTS: { lang: DetectedLang; re: RegExp }[] = [
  { lang: "gu-IN", re: /[\u0A80-\u0AFF]/g },
  { lang: "ta-IN", re: /[\u0B80-\u0BFF]/g },
  { lang: "te-IN", re: /[\u0C00-\u0C7F]/g },
  { lang: "kn-IN", re: /[\u0C80-\u0CFF]/g },
  { lang: "ml-IN", re: /[\u0D00-\u0D7F]/g },
];

function tokenize(text: string): string[] {
  // Devanagari-aware: letters + combining marks form a word; \b does not work for Devanagari.
  return text
    .toLowerCase()
    .split(/[^\p{L}\p{M}\p{N}]+/u)
    .filter(Boolean);
}

export function detectLang(text: string): LangDetection {
  const tokens = tokenize(text);
  if (tokens.length === 0) return { lang: "en-IN", confidence: 0 };

  const letters = text.replace(/[^\p{L}\p{M}]/gu, "");
  const devaCount = (text.match(DEVANAGARI) ?? []).length;
  const devaRatio = letters.length > 0 ? devaCount / letters.length : 0;

  // Script detection: Latin words mixed in ("Doctor", drug names) must not flip the language.
  if (letters.length > 0) {
    let best: { lang: DetectedLang; ratio: number } | null = null;
    for (const { lang, re } of SCRIPTS) {
      const ratio = (text.match(re) ?? []).length / letters.length;
      if (ratio > (best?.ratio ?? 0)) best = { lang, ratio };
    }
    if (best && best.ratio > 0.3 && best.ratio > devaRatio) {
      return { lang: best.lang, confidence: Math.min(1, 0.6 + best.ratio * 0.4) };
    }
  }

  let mr = 0;
  let hi = 0;
  for (const t of tokens) {
    if (MARATHI.has(t)) mr += 1;
    else if (HINDI.has(t)) hi += 1;
  }

  const share = (n: number) => Math.min(1, Math.max(0.6, n / Math.max(2, tokens.length * 0.4)));

  // Marathi-only markers win ties against shared/Hindi markers.
  if (mr > 0 && mr >= hi) return { lang: "mr-IN", confidence: share(mr) };
  if (hi > 0) return { lang: "hi-IN", confidence: share(hi) };
  // Devanagari script with no marker: Hindi is the safer default.
  if (devaRatio > 0.3) return { lang: "hi-IN", confidence: 0.5 };
  return { lang: "en-IN", confidence: devaRatio === 0 ? 0.8 : 0.5 };
}
