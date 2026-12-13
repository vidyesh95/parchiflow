import { extractNameAndStrength, getDrugById, matchDrug } from "./drug-matcher";
import type { Stage } from "@/lib/workflow/types";
import { normalize, normalizeForCommand, tokenize } from "./normalize";
import { extractSchedule } from "./rx-parser";
import type { FrequencyCode, SafetyFlag } from "./types";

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
  /** "repeat previous medicines", "wahi dawai": re-add the scanned earlier visit's medicines. */
  | { type: "repeat_previous" }
  | { type: "confirm" }
  /**
   * `lines` = every requested line, spoken order, de-duplicated, each >= 1; `line` = lines[0].
   * `lines: []` with `line: 0` = "delete the line" said without a number (the app asks which).
   */
  | { type: "delete_line"; line: number; lines: number[] }
  | { type: "add" }
  | { type: "change" }
  /** "remove azithral", "azithral hatao": resolved against the rows by the reducer. */
  | { type: "delete_drug"; name: string }
  /** "make it 5 days", "change Dolo to twice a day": name absent = the last row. */
  | { type: "edit_row"; name?: string; frequency?: FrequencyCode; durationDays?: number }
  /** "reopen parchi", "parchi phir se kholo": after sync only (the Reopen button, by voice). */
  | { type: "reopen" };

const NEW_PATIENT = [
  "naya patient",
  "new patient",
  "next patient",
  "नया पेशेंट",
  "नया पेशंट",
  "नया मरीज",
  "नवीन रुग्ण",
  "नया patient",
  "न्यू पेशेंट",
  "न्यू पेशंट",
  "नेक्स्ट पेशेंट",
  "नेक्स्ट पेशंट",
  // Tamil / Telugu / Kannada / Malayalam / Gujarati: transliterated and native
  "நியூ பேஷண்ட்",
  "நியூ பேஷன்ட்",
  "நெக்ஸ்ட் பேஷண்ட்",
  "புது நோயாளி",
  "அடுத்த நோயாளி",
  "న్యూ పేషెంట్",
  "నెక్స్ట్ పేషెంట్",
  "కొత్త పేషెంట్",
  "కొత్త రోగి",
  "తర్వాతి పేషెంట్",
  "ನ್ಯೂ ಪೇಷೆಂಟ್",
  "ನೆಕ್ಸ್ಟ್ ಪೇಷೆಂಟ್",
  "ಹೊಸ ರೋಗಿ",
  "ಹೊಸ ಪೇಷೆಂಟ್",
  "ಮುಂದಿನ ರೋಗಿ",
  "ന്യൂ പേഷ്യന്റ്",
  "നെക്സ്റ്റ് പേഷ്യന്റ്",
  "പുതിയ രോഗി",
  "അടുത്ത രോഗി",
  "ન્યૂ પેશન્ટ",
  "નેક્સ્ટ પેશન્ટ",
  "નવો દર્દી",
  "નવા દર્દી",
  "આગલા દર્દી",
];
/**
 * Non-fuzzy start phrases. The fuzzy "write parchi" family (en-IN / hi-IN
 * mis-hearings) is handled by START_TIGHT / START_LOOSE below.
 */
const START_DICTATION = [
  "write prescription",
  "start prescription",
  "write rx",
  "prescription likho",
  "prescription likhiye",
  "parchi likho",
  "parchi likhiye",
  "start dictation",
  "पर्ची लिखो",
  "पर्ची लिखिए",
  "प्रिस्क्रिप्शन लिखो",
  "प्रिस्क्रिप्शन लिखिए",
  "चिठ्ठी लिहा",
  "चिट्ठी लिखो",
  "राइट प्रिस्क्रिप्शन",
  "राइट आरएक्स",
  "स्टार्ट डिक्टेशन",
];
const DONE = [
  "parchi complete",
  "parchi ho gaya",
  "parchi ho gayi",
  "that is all",
  "that s all",
  "bas ho gaya",
  "बस हो गया",
  "पर्ची डन",
  "पर्ची हो गई",
  "दैट्स ऑल",
  "दैट इज ऑल",
  "parchi is done",
];
/** Only matched when it is the whole utterance ("bas"), never inside a longer sentence. */
const DONE_EXACT = ["bas", "बस"];
const CONFIRM = [
  "confirm",
  "confirmed",
  "theek hai confirm",
  "haan confirm",
  "ha confirm",
  "ok confirm",
  "कन्फर्म",
  "हाँ कन्फर्म",
  "हां कन्फर्म",
  "ठीक है कन्फर्म",
  "कंफर्म",
  "कन्फर्म्ड",
];
const CHANGE = ["change", "badlo", "change karo", "बदलो", "बदल दो", "बदला"];

const DELETE_WORDS =
  "hatao|hata do|hata dijiye|hata|delete|remove|हटाओ|हटा दो|हटाइए|हटा|काढा|काढून टाका|डिलीट";
// Edge words around a spoken delete: "haan, line 2 hatao", "ok delete line 3 please".
const DELETE_FILLERS = new Set([
  "ok",
  "okay",
  "please",
  "now",
  "doctor",
  "and",
  "then",
  "so",
  "also",
  "yes",
  "haan",
  "han",
  "haa",
  "ha",
  "ho",
  "ab",
  "हाँ",
  "हां",
  "हो",
]);
const LINE_NOUN = "line|lines|लाइन|ओळ";
const NUM_WORD = "number|no";
const DEL_SEP = "and|aur|ani|आणि|और";
/** "5", "5 4 3 and 1": numbers with optional separators (commas/& are stripped by normalize). */
const NUM_LIST = `\\d+(?:\\s+(?:(?:${DEL_SEP})\\s+)?\\d+)*`;
const DEL_POLITE = "(?:\\s+(?:karo|kar do|kijiye|करो|कर दो|करा))?";
const DELETE_VERB_FIRST = new RegExp(
  `^(?:${DELETE_WORDS})\\s+(?:(?:the|this)\\s+)?(?:(?:${LINE_NOUN})\\s+)?(?:(?:${NUM_WORD})\\s+)?(${NUM_LIST})$`,
);
/** Garbled "delete tab and to line one": up to 3 junk words before a mandatory line word. */
const DELETE_VERB_JUNK = new RegExp(
  `^(?:${DELETE_WORDS})\\s+(?:\\S+\\s+){0,3}?(?:${LINE_NOUN})\\s+(?:(?:${NUM_WORD})\\s+)?(${NUM_LIST})$`,
);
const DELETE_NUM_FIRST = new RegExp(
  `^(?:${LINE_NOUN})\\s+(?:(?:${NUM_WORD})\\s+)?(${NUM_LIST})\\s+(?:the\\s+)?(?:${DELETE_WORDS})${DEL_POLITE}$`,
);
const DELETE_NO_NUMBER = new RegExp(
  `^(?:(?:${DELETE_WORDS})\\s+(?:(?:the|this)\\s+)?(?:${LINE_NOUN})|(?:(?:the|this)\\s+)?(?:${LINE_NOUN})\\s+(?:${DELETE_WORDS})${DEL_POLITE})$`,
);

/** Whole-utterance delete-line detection on the number-mapped text. */
function detectDeleteLine(nNum: string): Command | null {
  const toks = tokenize(nNum);
  let lo = 0;
  let hi = toks.length;
  while (lo < hi && DELETE_FILLERS.has(toks[lo]!)) lo++;
  while (hi > lo && DELETE_FILLERS.has(toks[hi - 1]!)) hi--;
  const core = toks.slice(lo, hi);
  if (core.length === 0) return null;
  const text = core.join(" ");
  const m =
    DELETE_VERB_FIRST.exec(text) ?? DELETE_NUM_FIRST.exec(text) ?? DELETE_VERB_JUNK.exec(text);
  if (m?.[1]) {
    const lines = [
      ...new Set(
        m[1]
          .match(/\d+/g)!
          .map(Number)
          .filter((x) => x >= 1),
      ),
    ];
    const first = lines[0];
    return first === undefined ? null : { type: "delete_line", line: first, lines };
  }
  if (core.length <= 5 && DELETE_NO_NUMBER.test(text)) {
    return { type: "delete_line", line: 0, lines: [] };
  }
  return null;
}

const norm = (list: string[]): string[] => list.map((p) => normalizeForCommand(p));
const NEW_N = norm(NEW_PATIENT);
const START_N = norm(START_DICTATION);
const DONE_N = norm(DONE);
const DONE_EXACT_N = norm(DONE_EXACT);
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
 * Fuzzy "write parchi" / "done parchi" for live en-IN / hi-IN speech. Chrome
 * spells "parchi" many ways and often glues the command onto the previous
 * sentence, so these match anywhere in the utterance. Two tiers:
 *  - TIGHT: verb + a parchi-family noun. Safe in every stage.
 *  - LOOSE: Chrome's worse mishearings ("white party", "write patchy"). These
 *    are ordinary words in crowd chatter, so they fire only while LISTENING
 *    with at least one symptom captured (START) / while DICTATING (DONE).
 */
export interface CommandContext {
  stage?: Stage;
  symptomCount?: number;
  /** Rows plus lab tests on the parchi. When given, a sign-off / edit needs at least one. */
  itemCount?: number;
  /** A spoken question is open: a bare "yes" belongs to it, not to the review confirmation. */
  questionOpen?: boolean;
}

const PARCHI_NOUN = String.raw`(?:parchi|prachi|parcha|parche|paarchi|purchi|parchee|parchy|perchi|parchie|parchis|purchy|purchee|perchy|paachi|pachhi|pachi|parshi|partchi|पर्ची|परची|प्राची|पर्चा|பர்ச்சி|பர்சி|பர்ச்சீ|పర్చి|పర్చీ|ಪರ್ಚಿ|ಪರ್ಚೀ|പർച്ചി|പർച്ചീ|પરચી|પર્ચી)`;
const PARTY_NOUN = String.raw`(?:party|patchy|parcel|पार्टी)`;
const WRITE_VERB_TIGHT = String.raw`(?:write|right|rite|wright|raite|light|ryte|rait|ride|white|राइट|राईट|रायट|लाइट|ரைட்|రైట్|ರೈಟ್|റൈറ്റ്|રાઈટ|રાઇટ)`;
const WRITE_VERB_LOOSE = String.raw`(?:white|ride|write|right|light|राइट|राईट|रायट|लाइट)`;
const DONE_VERB = String.raw`(?:done|dun|don|dan|डन्|डन|दन)`;
/** Adjacent, or joined ("writeparchi"), or with one filler word ("write the parchi"). */
const GAP = String.raw`(?:\s+(?:a|the|my|ek)\s+|\s*)`;

const HEAD = String.raw`(?:^|\s)`;
const TAIL = String.raw`(?:\s|$)`;

const START_TIGHT = new RegExp(
  String.raw`${HEAD}${WRITE_VERB_TIGHT}${GAP}${PARCHI_NOUN}${TAIL}` +
    String.raw`|${HEAD}${PARCHI_NOUN}\s+(?:likho|likhiye|likh|लिखो|लिखिए)${TAIL}` +
    String.raw`|${HEAD}(?:write|start)\s+(?:the\s+)?(?:prescription|dictation)${TAIL}`,
);
const START_LOOSE = new RegExp(`${HEAD}${WRITE_VERB_LOOSE}${GAP}${PARTY_NOUN}${TAIL}`);
const DONE_TIGHT = new RegExp(
  String.raw`${HEAD}${DONE_VERB}${GAP}${PARCHI_NOUN}${TAIL}` +
    String.raw`|${HEAD}${PARCHI_NOUN}\s+(?:done|dun|डन|is done|complete|ho gaya|ho gayi)${TAIL}`,
);
const DONE_LOOSE = new RegExp(`${HEAD}${DONE_VERB}${GAP}${PARTY_NOUN}${TAIL}`);

/* ------------------------------------------------------------------ */
/* Off-script phrasing: plain-English synonyms, whole short utterances */
/* ------------------------------------------------------------------ */

const PARCHI_STAGES: ReadonlySet<Stage> = new Set([
  "DICTATING",
  "COUNTDOWN",
  "REVIEW",
  "SAFETY_HOLD",
]);
const FILLERS = new Set([
  "ok",
  "okay",
  "please",
  "now",
  "doctor",
  "so",
  "alright",
  "ji",
  "sir",
  "thanks",
]);
const START_FILLERS = new Set([
  ...FILLERS,
  "let",
  "s",
  "lets",
  "we",
  "can",
  "shall",
  "i",
  "will",
  "to",
]);

const DONE_SYNONYMS = new Set([
  "done",
  "finish",
  "finished",
  "complete",
  "completed",
  "save",
  "save prescription",
  "submit",
  "print",
  "print prescription",
  "that s it",
  "thats it",
  "all done",
  "done prescription",
  "prescription done",
  "end consultation",
  "sign it",
  "sign off",
  "sync",
]);
const START_SYNONYMS = new Set([
  "prescription",
  "new prescription",
  "rx",
  "new rx",
  "medicines",
  "medicine",
  "prescribe",
  "prescribing",
  "start prescribing",
]);
const NEW_CONSULT_SYNONYMS = new Set([
  "new consultation",
  "new consult",
  "start new consult",
  "start new consultation",
  "new case",
  "start new case",
  "begin new consultation",
]);
/** Greedy: every token must belong to one of these phrases ("yes looks good", "haan theek hai"). */
const REVIEW_YES = [
  "looks good",
  "go ahead",
  "theek hai",
  "thik hai",
  "sahi hai",
  "yes",
  "yeah",
  "yep",
  "ok",
  "okay",
  "correct",
  "fine",
  "haan",
  "ha",
  "ji",
  "sure",
];

/** Whole short utterance: at most `maxTokens` tokens, and once the fillers go, exactly one of `set`. */
function isWholePhrase(
  n: string,
  set: ReadonlySet<string>,
  fillers: ReadonlySet<string>,
  maxTokens: number,
): boolean {
  const tokens = tokenize(n);
  if (tokens.length === 0 || tokens.length > maxTokens) return false;
  return set.has(tokens.filter((t) => !fillers.has(t)).join(" "));
}

function isReviewYes(n: string): boolean {
  let tokens = tokenize(n);
  if (tokens.length === 0 || tokens.length > 4) return false;
  tokens = tokens.filter(
    (t) => t !== "please" && t !== "that" && t !== "s" && t !== "is" && t !== "it",
  );
  let rest = tokens.join(" ");
  while (rest.length > 0) {
    const hit = REVIEW_YES.find((p) => rest === p || rest.startsWith(`${p} `));
    if (!hit) return false;
    rest = rest.slice(hit.length).trim();
  }
  return tokens.length > 0;
}

const NAMELESS = new Set([
  "it",
  "this",
  "that",
  "them",
  "all",
  "everything",
  "line",
  "lines",
  "the",
  "one",
]);
const DEL_VERB = String.raw`(?:remove|delete|drop|stop|cancel|discard|take off|hatao|hata do|hata dijiye|हटाओ|हटा दो)`;
const DELETE_DRUG_PRE = new RegExp(
  String.raw`^(?:(?:please|ok|okay|now|doctor)\s+)*${DEL_VERB}\s+(?:the\s+|this\s+)?(.+?)(?:\s+please)?$`,
);
const DELETE_DRUG_POST = new RegExp(
  String.raw`^(?:the\s+)?(.+?)\s+(?:hatao|hata do|hata dijiye|हटाओ|हटा दो|remove|delete|drop|stop)(?:\s+please)?$`,
);

function drugNameOf(raw: string | undefined): string | null {
  const name = (raw ?? "").trim();
  const tokens = tokenize(name);
  if (tokens.length === 0 || tokens.length > 4) return null;
  if (tokens.some((t) => NAMELESS.has(t) || LINE_WORD_SET.has(t))) return null;
  // A strength may follow the name ("Pan 40", "Dolo 650"); a bare number is a line ("delete 2").
  if (/^\d+$/.test(tokens[0]!) || tokens.filter((t) => !/^\d+$/.test(t)).length === 0) return null;
  return name;
}
const LINE_WORD_SET = new Set(["line", "lines", "number", "no", "लाइन", "ओळ"]);

const EDIT_UNNAMED =
  /^(?:please\s+)?(?:make|set|change|update)\s+(?:it|that|this)\s+(?:to\s+|for\s+|as\s+)?(.+)$/;
const EDIT_NAMED =
  /^(?:please\s+)?(?:make|set|change|update)\s+(?:the\s+)?(.+?)\s+(?:to|for|as)\s+(.+)$/;

function detectEdit(n: string): Command | null {
  const unnamed = EDIT_UNNAMED.exec(n);
  const named = unnamed ? null : EDIT_NAMED.exec(n);
  const rest = unnamed?.[1] ?? named?.[2];
  if (!rest || tokenize(rest).length > 6) return null;
  const name = named ? drugNameOf(named[1]) : undefined;
  if (name === null) return null;
  const sched = extractSchedule(rest);
  if (sched.frequency === undefined && sched.durationDays === undefined) return null;
  return { type: "edit_row", ...(name ? { name } : {}), ...sched };
}

/**
 * Re-prescribe the scanned previous visit. Tight on purpose: the whole utterance (a few tokens) must be
 * the phrase, so "repeat CBC after 3 days" / "repeat the dose if fever comes back" / "continue paracetamol"
 * never match, and a dictated line ("tab dolo 650 tds, repeat after 6 hours") is left alone.
 */
const REPEAT_OBJECT = String.raw`(?:medicines?|medications?|meds?|prescription|treatment|rx|dawai|dawa|davai|dava|aushadh(?:e|a)?)`;
const REPEAT_PREVIOUS_RES: RegExp[] = [
  // "repeat previous / last / old / same medicines", "repeat the last prescription"
  new RegExp(
    String.raw`^(?:(?:please|ok|okay|now|doctor)\s+)*repeat\s+(?:the\s+)?(?:previous|last|old|earlier|same)\s+${REPEAT_OBJECT}(?:\s+please)?$`,
  ),
  // "same medicines as last time / as before"
  new RegExp(
    String.raw`^(?:(?:please|ok|okay|now|doctor)\s+)*(?:the\s+)?same\s+${REPEAT_OBJECT}(?:\s+(?:as\s+(?:last\s+time|before|earlier|previous(?:ly)?)|again))?(?:\s+please)?$`,
  ),
  // "continue the same treatment / medicines"
  new RegExp(
    String.raw`^(?:(?:please|ok|okay|now|doctor)\s+)*continue\s+(?:the\s+)?same\s+${REPEAT_OBJECT}(?:\s+please)?$`,
  ),
  // Hinglish: "wahi dawai", "pichli dawai repeat / chalu / continue"
  new RegExp(
    String.raw`^(?:(?:please|ok|okay|now|doctor)\s+)*(?:wahi|wohi|vahi)\s+${REPEAT_OBJECT}(?:\s+(?:repeat|chalu|continue|do|dena|karo))?$`,
  ),
  new RegExp(
    String.raw`^(?:(?:please|ok|okay|now|doctor)\s+)*(?:pichli|pichhli|pehle\s+wali|pehli)\s+${REPEAT_OBJECT}(?:\s+(?:repeat|chalu|continue)(?:\s+(?:karo|kar do|do))?)?$`,
  ),
  // Marathi: "tich aushadhe", "tech aushadh"
  new RegExp(
    String.raw`^(?:(?:please|ok|okay|now|doctor)\s+)*(?:tich|tech|titch)\s+${REPEAT_OBJECT}(?:\s+(?:dya|de|repeat|chalu))?$`,
  ),
  // Marathi / Hindi native script
  /^(?:तीच|तेच|वही|वहीं)\s+(?:औषधे|औषध|दवाई|दवा|दवाइयाँ|दवाइयां)(?:\s+(?:द्या|दे|दो|दीजिए))?$/,
];

function detectRepeatPrevious(n: string): Command | null {
  if (tokenize(n).length > 7) return null;
  return REPEAT_PREVIOUS_RES.some((re) => re.test(n)) ? { type: "repeat_previous" } : null;
}

function detectDeleteDrug(n: string): Command | null {
  const m = DELETE_DRUG_PRE.exec(n) ?? DELETE_DRUG_POST.exec(n);
  const name = drugNameOf(m?.[1]);
  return name ? { type: "delete_drug", name } : null;
}

/**
 * Detects a voice command. Returns null for ordinary speech/dictation.
 * "Add Tab Cetzine 10 HS" returns {type:"add"}; the caller still parses the rows.
 * "Prescription likho. Diagnosis ..." returns start_dictation; the caller parses the remainder.
 *
 * Without `ctx` only the tight matchers run (safe anywhere). Pass the workflow
 * stage and symptom count to also enable the context-gated loose matchers.
 */
const REOPEN_LEAD = new Set(["ok", "okay", "please", "doctor", "haan", "yes", "so", "now", "and"]);
const PARCHI_WORDS = "parchi|parchee|parchy|perchi|prescription|rx|पर्ची|परची|प्रिस्क्रिप्शन";
/** Whole utterance: "reopen", "reopen the parchi", "open parchi again", "edit prescription",
 *  "parchi phir se kholo", "पर्ची खोलो", "parchi parat ughda". */
const REOPEN_RE = new RegExp(
  `^(?:re ?open(?: it| the (?:${PARCHI_WORDS})| (?:${PARCHI_WORDS}))?(?: again)?` +
    `|(?:open|edit) (?:the )?(?:${PARCHI_WORDS})(?: again)?` +
    `|(?:${PARCHI_WORDS}) (?:(?:phir|fir|phirse|firse|phir se|fir se|parat|punha|again|फिर|फिर से|परत|पुन्हा) )?` +
    `(?:kholo|khol do|kholiye|ughda|ughad|open|reopen|खोलो|खोल दो|उघडा))$`,
);
function isReopen(n: string): boolean {
  const toks = tokenize(n);
  let lo = 0;
  let hi = toks.length;
  while (lo < hi && REOPEN_LEAD.has(toks[lo]!)) lo++;
  while (hi > lo && (toks[hi - 1] === "please" || toks[hi - 1] === "now")) hi--;
  return hi - lo <= 6 && REOPEN_RE.test(toks.slice(lo, hi).join(" "));
}

export function detectCommand(text: string, ctx: CommandContext = {}): Command | null {
  // No number-word mapping here: "don parchi" must stay "don parchi", not "2 parchi".
  const n = normalizeForCommand(text);
  if (!n) return null;

  // Delete-line needs spoken numbers ("line two delete").
  const nNum = normalize(text);
  const delLine = detectDeleteLine(nNum);
  if (delLine) return delLine;

  // Off-script edits of the parchi (only when one exists): "remove azithral", "make it 5 days".
  if (
    ctx.stage &&
    PARCHI_STAGES.has(ctx.stage) &&
    (ctx.itemCount === undefined || ctx.itemCount > 0)
  ) {
    const edit = detectDeleteDrug(n) ?? detectEdit(n);
    if (edit) return edit;
  }
  // After the parchi is committed the doctor can still say "remove ibuprofen" (not other edits).
  if (ctx.stage === "COMMITTED" && (ctx.itemCount === undefined || ctx.itemCount > 0)) {
    const del = detectDeleteDrug(n);
    if (del) return del;
  }
  if (ctx.stage === "COMMITTED" && isReopen(n)) return { type: "reopen" };

  // Before the new-patient / dictation matchers: "repeat previous prescription" is not "write prescription".
  const repeat = detectRepeatPrevious(n);
  if (repeat) return repeat;

  if (NEW_N.some((p) => contains(n, p)) && tokenize(n).length <= 6) return { type: "new_patient" };
  if (isWholePhrase(n, NEW_CONSULT_SYNONYMS, FILLERS, 5)) return { type: "new_patient" };

  const lead = START_TIGHT.exec(n);
  if (lead && lead.index === 0) {
    return { type: "start_dictation", rest: n.slice(lead[0].length).trim() };
  }
  const startPhrase = START_N.find((p) => startsWithPhrase(n, p));
  if (startPhrase) return { type: "start_dictation", rest: n.slice(startPhrase.length).trim() };
  if (lead && tokenize(n).length <= 5) return { type: "start_dictation" };
  if (isShortWith(n, START_N, 5)) return { type: "start_dictation" };
  if (
    (ctx.stage === "LISTENING" || ctx.stage === "IDLE") &&
    isWholePhrase(n, START_SYNONYMS, START_FILLERS, 4)
  ) {
    return { type: "start_dictation", rest: "" };
  }

  if (isShortWith(n, DONE_N, 4) || DONE_EXACT_N.includes(n)) return { type: "done" };
  // Plain-English sign-off ("done", "that's it", "save"): only as a whole short utterance, and only
  // when a parchi exists, so conversation ("that's it, doctor") in LISTENING never signs anything.
  if (
    ctx.stage &&
    PARCHI_STAGES.has(ctx.stage) &&
    (ctx.itemCount === undefined || ctx.itemCount > 0) &&
    isWholePhrase(n, DONE_SYNONYMS, FILLERS, 4)
  ) {
    return { type: "done" };
  }
  // Done before write: "done parchi" must not be read as dictation start.
  const tokens = tokenize(n).length;
  if (tokens <= 8 && (DONE_TIGHT.test(n) || (ctx.stage === "DICTATING" && DONE_LOOSE.test(n)))) {
    return { type: "done" };
  }

  const loose =
    ctx.stage === "LISTENING" && (ctx.symptomCount ?? 0) >= 1 ? START_LOOSE.exec(n) : null;
  const w = lead ?? loose;
  if (w) {
    return {
      type: "start_dictation",
      rest: n.slice(w.index + w[0].length).trim(),
      mid: n.slice(0, w.index).trim().length > 0,
    };
  }
  if (isShortWith(n, CONFIRM_N, 4)) return { type: "confirm" };
  if (ctx.stage === "REVIEW" && !ctx.questionOpen && isReviewYes(n)) return { type: "confirm" };
  if (
    startsWithPhrase(n, "add") ||
    startsWithPhrase(n, "aur likho") ||
    startsWithPhrase(n, "और लिखो")
  ) {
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

/** Leading yes-words are dropped before matching ("Haan, Dolo 650." -> "Dolo 650"). */
// Native-script yes words (Tamil / Telugu / Kannada / Malayalam / Gujarati) need a letter-aware boundary: JS \b is Latin-only.
const NATIVE_YES = String.raw`(?:ஆமாம்|ஆமா|சரி|అవునండి|అవును|సరే|ಹೌದು|ಸರಿ|അതെ|ശരി|હાં|હા|બરાબર)(?![\p{L}\p{M}])`;
const LEADING_YES = new RegExp(
  String.raw`^(?:(?:(?:haanji|haan|haa|han|ha|yes|ji)\b|${NATIVE_YES})[\s,.!?;:-]*)+`,
  "iu",
);
const SWAP_TO = /\b(?:replace|change|switch|swap|badlo|badal)\b.*?\b(?:with|to|into|se)\s+(.+)$/i;
const ANSWER_LEAD =
  /^(?:(?:no|nahi|nahin|not that)[\s,.]+)?(?:(?:i\s+)?(?:meant|mean)|use|give|go with|make it|select|choose|take|it(?:'s|\s+is)|that(?:'s|\s+is)|i said|correct is)\s+(?:the\s+)?/i;
const YES_ONLY = new RegExp(
  String.raw`^(?:(?:(?:haanji|haan|haa|han|ha|yes|yeah|ji)\b|${NATIVE_YES})[\s,.!?;:-]*)+$`,
  "iu",
);

export function resolveByVoice(
  text: string,
  flags: SafetyFlag[],
): { flagId: string; optionIndex: number } | null {
  const trimmed = text.trim();
  // A bare "haan" answers a yes / no "Did you mean X?" (low_confidence with one candidate only; never LASA).
  if (YES_ONLY.test(trimmed)) {
    const f = flags[0];
    const replaces = f?.options.filter((o) => o.action === "replace") ?? [];
    if (f?.kind === "low_confidence" && replaces.length === 1) {
      return { flagId: f.id, optionIndex: f.options.indexOf(replaces[0]!) };
    }
    return null;
  }
  const stripped = trimmed.replace(LEADING_YES, "").trim();
  text = stripped || trimmed;
  // "Replace Pan 40 with Pan-D 40" / "change it to Pan-D 40": the answer is what comes after.
  const swap = SWAP_TO.exec(text);
  if (swap?.[1]) text = swap[1].trim();
  // "use Pan-D 40", "I meant Pan-D 40", "go with Pan-D 40": drop the lead-in.
  text = text.replace(ANSWER_LEAD, "").trim() || text;
  const n = normalizeForCommand(text);
  if (!n || flags.length === 0) return null;

  if (KEEP_WORDS.map(normalizeForCommand).some((p) => contains(n, p))) {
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
      if (score > 0 && o.strengthMg !== undefined && spoken.spokenStrength === o.strengthMg)
        score += 0.02;
      if (score >= 0.7 && (!best || score > best.score))
        best = { flagId: f.id, optionIndex, score };
    });
  }
  const chosen = best as { flagId: string; optionIndex: number; score: number } | null;
  return chosen ? { flagId: chosen.flagId, optionIndex: chosen.optionIndex } : null;
}

/* ------------------------------------------------------------------ */
/* Second Opinion: accept / override by voice                          */
/* ------------------------------------------------------------------ */

export interface FindingVoiceDecision {
  decision: "accept" | "override";
  /** Override reason ("" when none was given). Always "" for accept. */
  reason: string;
}

const ACCEPT_PHRASES = norm([
  "accept",
  "accepted",
  "accept karo",
  "accept it",
  "theek hai accept",
  "haan accept",
  "एक्सेप्ट",
  "स्वीकार",
]);
const OVERRIDE_PHRASES = norm(["override", "over ride", "overwrite", "ओवरराइड"]);
const REASON_WORDS = norm(["because", "kyunki", "kyonki", "kyuki", "क्योंकि", "since", "as"]);
const ACCEPT_MAX_TOKENS = 10;
const OVERRIDE_MAX_TOKENS = 10;
const REASON_MAX_TOKENS = 30;

/**
 * Tight matcher: the accept / override word must START the utterance, so normal
 * dictation ("... acceptable", "except ...") can never resolve a finding. The
 * caller only consults this when an open finding exists.
 */
export function resolveFindingByVoice(text: string): FindingVoiceDecision | null {
  const n = normalizeForCommand(text);
  if (!n) return null;
  const tokens = tokenize(n);

  if (tokens.length <= ACCEPT_MAX_TOKENS && ACCEPT_PHRASES.some((p) => startsWithPhrase(n, p))) {
    return { decision: "accept", reason: "" };
  }

  const override = OVERRIDE_PHRASES.find((p) => startsWithPhrase(n, p));
  if (!override) return null;
  const rest = n.slice(override.length).trim();
  if (rest === "") return { decision: "override", reason: "" };
  const reasonWord = REASON_WORDS.find((w) => startsWithPhrase(rest, w));
  if (reasonWord) {
    if (tokens.length > REASON_MAX_TOKENS) return null;
    return { decision: "override", reason: rest.slice(reasonWord.length).trim() };
  }
  return tokens.length <= OVERRIDE_MAX_TOKENS ? { decision: "override", reason: "" } : null;
}

/* ------------------------------------------------------------------ */
/* Second Opinion: spoken yes / no answer to the assistant's question  */
/* ------------------------------------------------------------------ */

export interface FindingAnswer {
  decision: "accept" | "override";
  /** Doctor's reason for a "no" (lower-cased, may be absent). */
  reason?: string;
}

const YES_PHRASES = norm([
  "yes",
  "yeah",
  "yep",
  "haan",
  "ha",
  "haanji",
  "ji haan",
  "ok",
  "okay",
  "theek hai",
  "thik hai",
  "sure",
  "go ahead",
  "do it",
  "kar do",
  "hata do",
  "badal do",
  "badal dijiye",
  "take it off",
  "हाँ",
  "हां",
  "ठीक है",
  "हटा दो",
  "कर दो",
  "बदल दो",
  // Tamil / Telugu / Kannada / Malayalam / Gujarati
  "ஆமா",
  "ஆமாம்",
  "சரி",
  "అవును",
  "అవునండి",
  "సరే",
  "ಹೌದು",
  "ಸರಿ",
  "അതെ",
  "ശരി",
  "હા",
  "હાં",
  "બરાબર",
  // STT mis-hearings of "accept"
  "accept",
  "except",
  "expect",
]);
const NO_PHRASES = norm([
  "no",
  "nope",
  "nahi",
  "nahin",
  "mat",
  "mat karo",
  "rehne do",
  "keep it",
  "override",
  "नहीं",
  "नही",
  "रहने दो",
  "வேண்டாம்",
  "இல்லை",
  "వద్దు",
  "లేదు",
  "ಬೇಡ",
  "ಇಲ್ಲ",
  "വേണ്ട",
  "ഇല്ല",
  "ના",
  "નહીં",
  "રહેવા દો",
]).toSorted((a, b) => b.length - a.length); // longest first: "mat karo" before "mat"
const ANSWER_REASON_LEAD = norm(["because", "kyunki", "kyonki", "क्योंकि", "since"]);
const ANSWER_MAX_TOKENS = 8;

/**
 * The doctor's spoken answer to "Shall I drop it from the prescription?".
 * The yes / no word must START a short (<= 8 tokens) utterance.
 *
 * Tradeoff: ordinary speech such as "no fever since yesterday" also starts with
 * "no". That is only safe because the caller consults this ONLY while a question
 * is open AND the assistant has finished speaking it (answer window open); outside
 * the window a short yes / no is ignored entirely.
 */
export function resolveFindingAnswer(text: string): FindingAnswer | null {
  const n = normalizeForCommand(text);
  if (!n || tokenize(n).length > ANSWER_MAX_TOKENS) return null;

  if (YES_PHRASES.some((p) => startsWithPhrase(n, p))) return { decision: "accept" };

  const no = NO_PHRASES.find((p) => startsWithPhrase(n, p));
  if (!no) return null;
  let reason = n.slice(no.length).trim();
  const lead = ANSWER_REASON_LEAD.find((w) => startsWithPhrase(reason, w));
  if (lead) reason = reason.slice(lead.length).trim();
  return reason ? { decision: "override", reason } : { decision: "override" };
}
