import { extractNameAndStrength, getDrugById, matchDrug } from "./drug-matcher";
import { normalize, tokenize } from "./normalize";
import type { SafetyFlag } from "./types";

export type Command =
  | { type: "new_patient" }
  | {
      type: "start_dictation";
      /** Normalised text after the command phrase. */
      rest?: string;
      /** True when speech preceded the command in the same utterance. */
      mid?: boolean;
    }
  | { type: "done" }
  | { type: "confirm" }
  | { type: "delete_line"; line: number }
  | { type: "add" }
  | { type: "change" };

const NEW_PATIENT = [
  "naya patient", "new patient", "next patient", "नया पेशेंट", "नया पेशंट", "नया मरीज", "नवीन रुग्ण", "नया patient",
  "न्यू पेशेंट", "न्यू पेशंट", "नेक्स्ट पेशेंट", "नेक्स्ट पेशंट",
];
const START_DICTATION = [
  "write parchi", "write prescription", "write rx", "prescription likho", "prescription likhiye", "parchi likho",
  "parchi likhiye", "start dictation", "पर्ची लिखो", "पर्ची लिखिए", "प्रिस्क्रिप्शन लिखो", "प्रिस्क्रिप्शन लिखिए",
  "चिठ्ठी लिहा", "चिट्ठी लिखो",
  // English commands as Chrome transcribes them while listening in hi-IN / mr-IN.
  "राइट पर्ची", "राईट पर्ची", "राइट परची", "राइट प्रिस्क्रिप्शन", "राइट आरएक्स", "स्टार्ट डिक्टेशन",
  "राइट पार्टी", "राईट पार्टी",
  // Common en-IN mis-hearings of "write parchi".
  "right parchi", "rite parchi", "write purchi", "right purchi", "write parchee", "write perchi", "write parchy",
  "write parchi please", "write party", "right party", "write a parchi", "write the parchi",
];
const DONE = [
  "done parchi", "parchi done", "parchi complete", "parchi ho gaya", "parchi ho gayi", "that is all", "that s all",
  "bas", "bas ho gaya", "बस", "बस हो गया", "पर्ची डन", "पर्ची हो गई", "डन पर्ची", "डन परची", "दन पर्ची",
  "दैट्स ऑल", "दैट इज ऑल", "डन पार्टी",
  "done purchi", "done party", "don parchi", "dan parchi", "done parchee", "done perchi", "parchi is done",
];
const CONFIRM = [
  "confirm", "confirmed", "theek hai confirm", "haan confirm", "ha confirm", "ok confirm", "कन्फर्म", "हाँ कन्फर्म",
  "हां कन्फर्म", "ठीक है कन्फर्म", "कंफर्म", "कन्फर्म्ड",
];
const CHANGE = ["change", "badlo", "change karo", "बदलो", "बदल दो", "बदला"];

const DELETE_WORDS = "hatao|hata do|hata dijiye|hata|delete|remove|हटाओ|हटा दो|हटाइए|हटा|काढा|काढून टाका|डिलीट";
const LINE_WORDS = "line|lines|लाइन|ओळ|number|no";
const DELETE_AFTER = new RegExp(`(?:${LINE_WORDS})\\s*(\\d+)\\s*(?:${DELETE_WORDS})`);
const DELETE_BEFORE = new RegExp(`(?:${DELETE_WORDS})\\s*(?:${LINE_WORDS})\\s*(\\d+)`);

const norm = (list: string[]): string[] => list.map((p) => normalize(p));
const NEW_N = norm(NEW_PATIENT);
const START_N = norm(START_DICTATION);
const DONE_N = norm(DONE);
const CONFIRM_N = norm(CONFIRM);
const CHANGE_N = norm(CHANGE);

function contains(text: string, phrase: string): boolean {
  return ` ${text} `.includes(` ${phrase} `);
}

function startsWithPhrase(text: string, phrase: string): boolean {
  return text === phrase || text.startsWith(`${phrase} `);
}

/** Short utterance that is (essentially) just the phrase. */
function isShortWith(text: string, phrases: string[], maxTokens: number): boolean {
  return tokenize(text).length <= maxTokens && phrases.some((p) => contains(text, p));
}

/**
 * Fuzzy "write parchi" / "done parchi" for live en-IN speech. Chrome spells
 * "parchi" many ways and often glues the command onto the previous sentence,
 * so these match anywhere in the utterance.
 */
const PARCHI = String.raw`(?:parchi|paachi|pachhi|parchee|parchy|parchie|parchis|purchi|purchy|purchee|perchi|perchy|pachi|parshi|partchi|party|patchy|parcel|पर्ची|परची|पार्टी)`;
const WRITE_ANYWHERE = new RegExp(
  String.raw`(?:^|\s)(?:write|right|rite|ride|white|wright|ryte|rait|राइट|राईट)\s+(?:a\s+|the\s+|my\s+)?${PARCHI}(?:\s|$)` +
    String.raw`|(?:^|\s)${PARCHI}\s+(?:likho|likhiye|likh|लिखो|लिखिए)(?:\s|$)` +
    String.raw`|(?:^|\s)(?:write|start)\s+(?:the\s+)?(?:prescription|dictation)(?:\s|$)`,
);
const DONE_ANYWHERE = new RegExp(
  String.raw`(?:^|\s)(?:done|don|dan|dun|डन)\s+${PARCHI}(?:\s|$)|(?:^|\s)${PARCHI}\s+(?:done|is done|complete|ho gaya|ho gayi)(?:\s|$)`,
);

/**
 * Detects a voice command. Returns null for ordinary speech/dictation.
 * "Add Tab Cetzine 10 HS" returns {type:"add"}; the caller still parses the rows.
 * "Prescription likho. Diagnosis ..." returns start_dictation; the caller parses the remainder.
 */
export function detectCommand(text: string): Command | null {
  const n = normalize(text);
  if (!n) return null;

  const del = DELETE_AFTER.exec(n) ?? DELETE_BEFORE.exec(n);
  if (del?.[1]) {
    const line = Number(del[1]);
    if (line >= 1) return { type: "delete_line", line };
  }

  if (NEW_N.some((p) => contains(n, p)) && tokenize(n).length <= 6) return { type: "new_patient" };
  const startPhrase = START_N.find((p) => startsWithPhrase(n, p));
  if (startPhrase) return { type: "start_dictation", rest: n.slice(startPhrase.length).trim() };
  if (isShortWith(n, START_N, 5)) return { type: "start_dictation" };
  if (isShortWith(n, DONE_N, 4)) return { type: "done" };
  // Done before write: "done parchi" must not be read as dictation start.
  if (DONE_ANYWHERE.test(n) && tokenize(n).length <= 8) return { type: "done" };
  const w = WRITE_ANYWHERE.exec(n);
  if (w) {
    return {
      type: "start_dictation",
      rest: n.slice(w.index + w[0].length).trim(),
      mid: n.slice(0, w.index).trim().length > 0,
    };
  }
  if (isShortWith(n, CONFIRM_N, 4)) return { type: "confirm" };
  if (startsWithPhrase(n, "add") || startsWithPhrase(n, "aur likho") || startsWithPhrase(n, "और लिखो")) {
    return { type: "add" };
  }
  if (isShortWith(n, CHANGE_N, 3)) return { type: "change" };
  return null;
}

/* ------------------------------------------------------------------ */

const KEEP_WORDS = ["keep", "keep it", "as is", "rehne do", "wahi rakho", "वही रखो", "रहने दो"];

/**
 * Maps a spoken answer ("Azithromycin 500") to the best option of an open flag.
 * Returns null when nothing matches confidently.
 */
const keepIdx = (f: SafetyFlag) => f.options.findIndex((o) => o.action === "keep");

export function resolveByVoice(
  text: string,
  flags: SafetyFlag[],
): { flagId: string; optionIndex: number } | null {
  const n = normalize(text);
  if (!n || flags.length === 0) return null;

  if (KEEP_WORDS.map(normalize).some((p) => contains(n, p))) {
    const f = flags[0];
    if (f && keepIdx(f) >= 0) return { flagId: f.id, optionIndex: keepIdx(f) };
  }

  const spoken = matchDrug(text);
  const { name: spokenName } = extractNameAndStrength(text);
  let best: { flagId: string; optionIndex: number; score: number } | null = null;

  for (const f of flags) {
    f.options.forEach((o, optionIndex) => {
      if (o.action !== "replace" || !o.drugId) return;
      const optDrug = getDrugById(o.drugId);
      if (!optDrug) return;
      let score = 0;
      if (spoken.drug) {
        if (spoken.drug.id === o.drugId) score = 1;
        else if (spoken.drug.molecule === optDrug.molecule) score = 0.95;
      }
      if (score === 0 && spokenName) {
        const label = extractNameAndStrength(o.label).name;
        if (label === spokenName) score = 0.9;
        else if (label.startsWith(spokenName) || spokenName.startsWith(label)) score = 0.75;
      }
      if (score > 0 && o.strengthMg !== undefined && spoken.spokenStrength === o.strengthMg) score += 0.02;
      if (score >= 0.7 && (!best || score > best.score)) best = { flagId: f.id, optionIndex, score };
    });
  }
  const chosen = best as { flagId: string; optionIndex: number; score: number } | null;
  return chosen ? { flagId: chosen.flagId, optionIndex: chosen.optionIndex } : null;
}
