import type { LangCode } from "@/lib/clinical/types";

/** Pure helpers for the live interpreter: prompt building and output cleanup (no I/O). */

export const MAX_TRANSLATE_CHARS = 400;
const MAX_OUTPUT_CHARS = 800;

export const LANG_NAME: Record<LangCode, string> = {
  "en-IN": "English",
  "hi-IN": "Hindi",
  "mr-IN": "Marathi",
  "ta-IN": "Tamil",
  "gu-IN": "Gujarati",
  "te-IN": "Telugu",
  "kn-IN": "Kannada",
  "ml-IN": "Malayalam",
};

const SCRIPT_NAME: Record<LangCode, string> = {
  "en-IN": "Latin",
  "hi-IN": "Devanagari",
  "mr-IN": "Devanagari",
  "ta-IN": "Tamil",
  "gu-IN": "Gujarati",
  "te-IN": "Telugu",
  "kn-IN": "Kannada",
  "ml-IN": "Malayalam",
};

export function buildTranslatePrompt(
  text: string,
  from: LangCode,
  to: LangCode,
): { system: string; user: string } {
  const target =
    to === "en-IN"
      ? "Use plain, simple English."
      : `Use simple everyday spoken ${LANG_NAME[to]} words that a patient would understand, written in the ${SCRIPT_NAME[to]} script.`;
  const system = [
    "You are a medical interpreter in an Indian outpatient clinic (OPD).",
    `Translate the utterance from ${LANG_NAME[from]} to ${LANG_NAME[to]}.`,
    target,
    "Keep drug names, numbers, doses and durations exact.",
    "Output only the translation: no quotes, no notes, no explanations, no transliteration.",
  ].join(" ");
  return { system, user: text.trim().slice(0, MAX_TRANSLATE_CHARS) };
}

/** Indic scripts: Devanagari through Malayalam (U+0900-U+0DFF). */
const INDIC_CHAR = /[\u0900-\u0DFF]/;

/** True when a line reported in a non-Latin-script language came back written in Latin letters only. */
export function needsNativeScript(text: string, lang: LangCode): boolean {
  if (lang === "en-IN" || SCRIPT_NAME[lang] === "Latin") return false;
  if (INDIC_CHAR.test(text)) return false;
  const latin = text.match(/[A-Za-z]/g);
  return latin !== null && latin.length >= 2;
}

/** Rewrites speech that was written in Latin letters into the language's own script, word for word. */
export function buildTransliteratePrompt(
  text: string,
  lang: LangCode,
): { system: string; user: string } {
  const system = [
    `Rewrite this ${LANG_NAME[lang]} speech, which was written in English (Latin) letters, in the ${SCRIPT_NAME[lang]} script, word for word.`,
    "Do not translate, correct or add anything.",
    "Keep numbers as 0-9 digits.",
    `Keep medicine names and English words like Doctor as they are spoken, in the ${SCRIPT_NAME[lang]} script is fine.`,
    "Output only the rewritten text.",
  ].join(" ");
  return { system, user: text.trim().slice(0, MAX_TRANSLATE_CHARS) };
}

/** Strips quotes, markdown, "Translation:" prefixes; trims and caps. Returns null when nothing usable is left. */
export function cleanTranslation(raw: string): string | null {
  let t = raw.replace(/```[a-z]*\n?/gi, "").replace(/```/g, "");
  t = t.replace(/[*_`#>]+/g, "");
  t = t.trim();
  // First line only if the model added a trailing note on later lines after a blank line.
  const blank = t.search(/\n\s*\n/);
  if (blank > 0) t = t.slice(0, blank);
  t = t.replace(
    /^\s*(?:translation|translated(?: text)?|output)\s*(?:\([^)]*\))?\s*[:：-]\s*/i,
    "",
  );
  t = t.replace(/\s*\n\s*/g, " ").trim();
  const quotePairs: [string, string][] = [
    ['"', '"'],
    ["'", "'"],
    ["“", "”"],
    ["‘", "’"],
    ["«", "»"],
  ];
  for (const [o, c] of quotePairs) {
    if (t.length >= 2 && t.startsWith(o) && t.endsWith(c)) {
      t = t.slice(o.length, t.length - c.length).trim();
      break;
    }
  }
  if (!t) return null;
  return t.length > MAX_OUTPUT_CHARS ? t.slice(0, MAX_OUTPUT_CHARS).trim() : t;
}
