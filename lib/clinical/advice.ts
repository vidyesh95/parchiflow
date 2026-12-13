/**
 * Patient advice dictated by the doctor ("Paani zyada piyo aur aaram karo", "Drink plenty of fluids",
 * "पाणी जास्त प्या", "Teen din baad dikhana"). Pure: no I/O. A clause is advice only when it matches an
 * advice pattern AND names no medicine, strength / frequency or lab test, so "Tab Dolo 650 TDS for 3
 * days" and "Advise CBC and Dengue NS1" stay with the row / lab parser. Gemini speech-to-text writes
 * Hindi / Marathi in Devanagari, Chrome in Latin: every pattern has both.
 */
import { matchDrug } from "./drug-matcher";
import { extractLabs } from "./labs";
import { normalize, tokenize } from "./normalize";

/* ------------------------------------------------------------------ */
/* Patterns (matched on normalize()d text: lowercase, no punctuation,  */
/* number words as digits, Devanagari nukta dropped)                   */
/* ------------------------------------------------------------------ */

const L = "\\p{L}\\p{M}\\p{N}";
/** Whole-word wrapper that also works for Devanagari (where \b does not). */
const W = (src: string): string => `(?<![${L}])(?:${src})(?![${L}])`;
const WORD = `[${L}]+`;
const build = (src: string): RegExp => new RegExp(src, "iu");
const alt = (words: string[]): string => words.join("|");

const FLUID_N = ["paani", "pani", "पानी", "पाणी", "water", "fluids?", "liquids?", "द्रव"];
const MANY = [
  "zyada",
  "jyada",
  "jada",
  "khoob",
  "khub",
  "jast",
  "bharpur",
  "bahut",
  "ज्यादा",
  "खूब",
  "जास्त",
  "भरपूर",
  "बहुत",
];
const DRINK_V = [
  "piyo",
  "pijiye",
  "pijie",
  "pina",
  "piye",
  "piyen",
  "pya",
  "pyave",
  "pyaa",
  "पियो",
  "पिएं",
  "पीएं",
  "पीना",
  "पीजिए",
  "पिजिए",
  "पिओ",
  "प्या",
  "प्यावे",
  "प्यायचे",
];

const FOLLOW_UNIT =
  "(?:din|dino|dinon|divas|divasani|divsani|diwasani|day|days|hafte|hafta|week|weeks|दिन|दिनों|दिवस|दिवसांनी|दिवसानी|हफ्ते|हफ्ता|सप्ताह|आठवडा|आठवड्यांनी|aathavdyani|athavdyani)";
const FOLLOW_N = "(?:\\d+|a|one|next|ek|एक|अगले|पुढच्या|agle|agla)";
const FOLLOW_VERB = alt([
  "aana",
  "aaiye",
  "aaiyega",
  "aaiega",
  "aaye",
  "aao",
  "aayiye",
  "aayein",
  "dikhana",
  "dikhaiye",
  "dikhao",
  "dikhayen",
  "milna",
  "ya",
  "yaa",
  "yave",
  "dakhva",
  "dakhava",
  "bhet",
  "bheta",
  "bhetave",
  "आना",
  "आइए",
  "आइये",
  "आएं",
  "आओ",
  "आइएगा",
  "दिखाना",
  "दिखाइए",
  "दिखाएं",
  "दिखाओ",
  "मिलना",
  "या",
  "यावे",
  "दाखवा",
  "भेटा",
  "भेटावे",
]);
const COME = alt([
  "aana",
  "aaiye",
  "aaiyega",
  "aaiega",
  "aao",
  "aayein",
  "milna",
  "dikhana",
  "ya",
  "yave",
  "bheta",
  "dakhva",
  "आना",
  "आइए",
  "आइये",
  "आएं",
  "आओ",
  "दिखाना",
  "दिखाइए",
  "मिलना",
  "या",
  "यावे",
  "भेटा",
  "दाखवा",
]);
const SYMPTOM_WORDS =
  "fever|pain|vomiting|vomit|bleeding|breathless\\w*|breathing|cough|rash|diarrh\\w+|weakness|dizziness|seizure";

const ADVICE_RES: { re: RegExp; allowLab?: boolean }[] = [
  // fluids
  {
    re: build(
      W(`drink(?: (?:plenty of|lots of|more|enough|adequate))? (?:water|fluids?|liquids?)`),
    ),
  },
  { re: build(W(`(?:plenty of|lots of|adequate|more) (?:water|fluids?|liquids?)`)) },
  { re: build(W(`increase (?:oral )?(?:water|fluids?)(?: intake)?`)) },
  {
    re: build(
      W(
        `(?:(?:${alt(FLUID_N)})(?: ${WORD})? (?:${alt(MANY)})|(?:${alt(MANY)}) (?:${alt(FLUID_N)}))(?: ${WORD})? (?:${alt(DRINK_V)})`,
      ),
    ),
  },
  // rest
  { re: build(W(`(?:take|complete|get|plenty of|adequate|bed|strict) rest`)) },
  { re: build(W(`rest for \\d+ (?:days?|weeks?)`)) },
  {
    re: build(
      W(
        `(?:aaram|aram|araam|आराम)(?: ${WORD})? (?:karo|kijiye|kijie|karna|kara|kar|kare|karen|karein|lo|lena|करो|करें|करना|कीजिए|करा|कर|करे|करिए|लो|लें)`,
      ),
    ),
  },
  // avoid / diet
  { re: build(W(`avoid`)), allowLab: true },
  { re: build(W(`parhez|parhej|परहेज`)), allowLab: true },
  {
    re: build(
      W(
        `(?:mat|na|nahi|nahin|nhi|मत|ना|न|नहीं) (?:khao|khana|khaye|khayein|khaiye|piyo|piye|piyen|pina|खाओ|खाना|खाएं|खायें|खाइए|पियो|पिएं|पीना|पीएं)`,
      ),
    ),
    allowLab: true,
  },
  {
    re: build(
      W(`(?:khau|piu|खाऊ|पिऊ) (?:naka|nako|naye|nye|नका|नको|नये)|tala|talaa|talava|टाळा|टाळावे|टाळणे`),
    ),
    allowLab: true,
  },
  {
    re: build(
      W(
        `(?:halka|halke|light|soft|bland|हल्का|हलका|हल्के|हलके)(?: )(?:khana|aahar|ahar|bhojan|jevan|diet|food|meals?|खाना|आहार|भोजन|जेवण)`,
      ),
    ),
  },
  // steam / gargle
  { re: build(W(`steam(?: inhalation)?`)) },
  {
    re: build(
      W(
        `(?:bhaap|bhap|bhaf|vaaf|vaf|vaph|भाप|भाफ|वाफ)(?: ${WORD})? (?:lo|lijiye|lijie|lena|lein|le|ghya|ghe|karo|kara|लें|लो|लीजिए|लीजिये|लेना|ले|घ्या|घ्यावी|घ्यावे|घे|करो|करा)`,
      ),
    ),
  },
  { re: build(W(`gargles?`)) },
  {
    re: build(
      W(
        `(?:garare|gargare|gargle|kulla|kullah|गरारे|गुळण्या|गुलण्या)(?: ${WORD})? (?:karo|kijiye|kare|karna|kara|kar|करें|करो|करना|कीजिए|करा|कर|करावे)`,
      ),
    ),
  },
  // follow-up
  {
    re: build(
      W(
        `(?:come(?: back)?|review|follow ?up|show|visit|return|see me|meet(?: me)?)(?: [a-z]+){0,3} (?:after|in|within) ${FOLLOW_N} (?:days?|weeks?|months?)`,
      ),
    ),
  },
  {
    re: build(
      W(
        `(?:come(?: back)?|review|follow ?up|show|visit|return) (?:me )?(?:tomorrow|next week|next month|day after tomorrow)`,
      ),
    ),
  },
  {
    re: build(
      W(
        `${FOLLOW_N} ${FOLLOW_UNIT}(?: ?(?:baad|bad|baat|mein|me|ke baad|बाद|में|नंतर|नन्तर))?(?: ${WORD}){0,3} (?:${FOLLOW_VERB})`,
      ),
    ),
  },
  { re: build(W(`(?:kal|parso|कल|परसों|उद्या)(?: ${WORD}){0,2} (?:${COME})`)) },
  // warning signs
  {
    re: build(
      W(
        `(?:come(?: back)?|return|visit|contact|call|report|see me|go to (?:the )?(?:hospital|er|emergency)|rush)(?: [a-z]+){0,4} if`,
      ),
    ),
  },
  {
    re: build(
      W(
        `if(?: ${WORD}){0,8} (?:persist\\w*|continu\\w*|increas\\w*|worsen\\w*|aggravat\\w*|severe|(?:does ?n[o']?t|not) (?:come down|reduce|settle|improve|subside))(?: ${WORD}){0,6} (?:come|return|visit|contact|call|report|see|review|rush|go)`,
      ),
    ),
  },
  {
    re: build(
      W(
        `if(?: ${WORD}){0,6} (?:${SYMPTOM_WORDS})(?: ${WORD}){0,8} (?:come|return|contact|call|report|rush)`,
      ),
    ),
  },
  {
    re: build(
      W(
        `(?:agar|agr|yadi|jab|अगर|यदि|जब|जर|jar)(?: ${WORD}){0,10} (?:to|toh|tab|tar|तो|तर)?(?: ${WORD}){0,3} (?:${COME}|sampark|संपर्क|hospital|अस्पताल)`,
      ),
    ),
  },
  {
    re: build(
      W(
        `(?:to|toh|तो|tar|तर)(?: ${WORD}){0,2} (?:turant|turat|fauran|foran|jaldi|lagech|lagec|तुरंत|फ़ौरन|फौरन|जल्दी|लगेच)(?: ${WORD}){0,2} (?:${COME}|hospital|अस्पताल|दवाखान्यात)`,
      ),
    ),
  },
  // mosquito
  { re: build(W(`mosquito (?:nets?|repellents?|coils?)`)) },
  { re: build(W(`mac(?:h|ch)h?ar ?dan[ie]|मच्छर ?दा[नण]ी`)) },
];

/** "advise rest", "advice: fluids", "सलाह", "instructions" → everything after is advice. */
const LEAD_RE = build(
  W(`advice|advise|advised|salah|salaah|instructions?|सलाह|सल्ला|सूचना`) +
    `(?:\\s*(?:is|hai|है|:|-))?`,
);
const COND_START = /^\s*(?:if|agar|agr|yadi|jab|jar|अगर|यदि|जब|जर)(?![\p{L}\p{M}\p{N}])/iu;
const LEAD_STRIP = new RegExp(
  `^[\\s:,\\-–]*(?:(?:${alt(["advice", "advise", "advised", "salah", "salaah", "instructions?", "सलाह", "सल्ला", "सूचना"])})(?![${L}]))?(?:\\s*(?:is|hai|है))?[\\s:,\\-–]*`,
  "iu",
);
const CONJ_LEAD = new RegExp(`^(?:and|aur|ani|tatha|also|आणि|और|तथा)(?![${L}])\\s*`, "iu");

/* ------------------------------------------------------------------ */
/* Guards: medicine / strength / frequency / lab                       */
/* ------------------------------------------------------------------ */

const ORDER_RE =
  /\b(?:tab|tabs|tablet|cap|caps|capsule|syp|syrup|inj|injection|inhaler|drops|sachet)\b|\b(?:od|bd|bid|tds|tid|qid|hs|sos|prn|stat)\b|\b\d\s?-\s?\d\s?-\s?\d\b|\b\d+(?:\.\d+)?\s*(?:mg|mcg|ml|gm|g|iu|units?)\b|\b(?:once|twice|thrice) (?:a |in a |per )?(?:day|daily)\b|\b\d times (?:a |per |in a )?day\b/i;

/** Dose forms and strengths: always a medicine order. */
const FORM_STRENGTH_RE =
  /\b(?:tab|tabs|tablet|cap|caps|capsule|syp|syrup|inj|injection|inhaler|drops|sachet)\b|\b\d+(?:\.\d+)?\s*(?:mg|mcg|ml|gm|g|iu|units?)\b/i;
/** Routines a doctor gives a frequency for without any medicine ("steam twice a day"). */
const ROUTINE_RE =
  /\b(?:steam|gargl\w*|bhaa?p|bhaf|vaa?f|garare|gargare|kullah?)\b|भाप|भाफ|वाफ|गरारे|गुळण्या|गुलण्या/iu;

function namesDrug(norm: string): boolean {
  const routine = ROUTINE_RE.test(norm);
  if (routine ? FORM_STRENGTH_RE.test(norm) : ORDER_RE.test(norm)) return true;
  const tokens = tokenize(norm).filter((t) => /^[a-z]{4,}$/.test(t));
  for (let i = 0; i < tokens.length; i++) {
    const one = matchDrug(tokens[i] ?? "");
    if (one.drug && one.confidence >= 0.9 && one.matchedBy !== "fuzzy") return true;
  }
  return false;
}

const namesLab = (text: string): boolean => extractLabs(text).length > 0;

/* ------------------------------------------------------------------ */
/* Clause walk                                                         */
/* ------------------------------------------------------------------ */

const SPLIT_RE = /([.।!?;\n]+|,|\s+(?:and|aur|ani|tatha|आणि|और|तथा)\s+)/iu;
const isSentenceDelim = (d: string): boolean => /[.।!?;\n]/.test(d);

function cleanAdvice(raw: string): string {
  let t = raw.trim();
  t = t.replace(LEAD_STRIP, "").replace(CONJ_LEAD, "");
  t = t.replace(/[\s.,;:!?।\-–]+$/u, "").trim();
  return t.replace(/^[^\p{L}\p{N}]+/u, "").replace(/^[a-z]/, (c) => c.toUpperCase());
}

interface Clause {
  text: string;
  /** Delimiter before this clause ("" for the first). */
  before: string;
}

function toClauses(text: string): Clause[] {
  const parts = text.split(SPLIT_RE);
  const out: Clause[] = [];
  for (let i = 0; i < parts.length; i += 2) {
    out.push({ text: parts[i] ?? "", before: i === 0 ? "" : (parts[i - 1] ?? "") });
  }
  // "Agar bukhar rahe, to turant aana": a conditional opener keeps its consequence.
  const merged: Clause[] = [];
  for (let i = 0; i < out.length; i++) {
    const c = out[i];
    if (!c) continue;
    const next = out[i + 1];
    if (
      COND_START.test(c.text) &&
      next &&
      !isSentenceDelim(next.before) &&
      !matchesAdvice(c.text)
    ) {
      merged.push({ text: `${c.text}${next.before}${next.text}`, before: c.before });
      i++;
    } else {
      merged.push(c);
    }
  }
  return merged;
}

function matchesAdvice(clause: string): boolean {
  const norm = normalize(clause);
  if (!norm || namesDrug(norm)) return false;
  return ADVICE_RES.some(({ re, allowLab }) => re.test(norm) && (allowLab || !namesLab(clause)));
}

/**
 * Pull the advice clauses out of a dictated utterance. `rest` is the text minus those clauses
 * (verbatim when nothing is advice), so medicines and labs in the same utterance still parse.
 */
export function extractAdvice(text: string): { advice: string[]; rest: string } {
  const clauses = toClauses(text);
  const advice: string[] = [];
  const seen = new Set<string>();
  const add = (raw: string) => {
    const a = cleanAdvice(raw);
    if (a && !seen.has(a.toLowerCase())) {
      seen.add(a.toLowerCase());
      advice.push(a);
    }
  };

  const kept: { text: string; before: string; gapBefore: string[] }[] = [];
  let gap: string[] = [];
  let leadActive = false;
  let conditional = false;
  let removedAny = false;

  for (const c of clauses) {
    if (isSentenceDelim(c.before)) {
      leadActive = false;
      conditional = false;
    }
    const norm = normalize(c.text);
    let keepText: string | null = c.text;
    let adv: string | null = null;

    const lead = LEAD_RE.exec(c.text);
    if (lead && !namesDrug(normalize(c.text.slice(lead.index + lead[0].length)))) {
      const post = c.text.slice(lead.index + lead[0].length);
      if (post.trim() && !namesLab(post)) {
        adv = post;
        keepText = c.text.slice(0, lead.index).trim() ? c.text.slice(0, lead.index) : null;
        leadActive = true;
      }
    } else if (norm && !namesDrug(norm)) {
      if (matchesAdvice(c.text)) {
        adv = c.text;
        keepText = null;
        conditional = COND_START.test(c.text) || /\b(?:if|avoid)\b/i.test(c.text);
      } else if (leadActive && !namesLab(c.text)) {
        adv = c.text;
        keepText = null;
      } else if (
        conditional &&
        advice.length > 0 &&
        !namesLab(c.text) &&
        norm.split(" ").length <= 6
      ) {
        // "Come back if fever persists and pain increases" / "Avoid spicy and outside food": the tail belongs to it.
        const last = advice.length - 1;
        const joiner = c.before.trim() === "," ? "," : " and";
        advice[last] =
          `${advice[last]}${joiner} ${cleanAdvice(c.text).replace(/^[A-Z](?=[a-z])/, (ch) => ch.toLowerCase())}`;
        seen.add((advice[last] ?? "").toLowerCase());
        keepText = null;
        removedAny = true;
      }
    }

    if (adv !== null) {
      add(adv);
      removedAny = true;
    }
    if (keepText !== null && keepText.trim()) {
      kept.push({ text: keepText, before: c.before, gapBefore: gap });
      gap = [];
    } else {
      gap.push(c.before);
    }
  }

  if (!removedAny) return { advice: [], rest: text };

  let rest = "";
  kept.forEach((k, i) => {
    if (i === 0) {
      rest = k.text;
      return;
    }
    const delims = [...k.gapBefore, k.before];
    const sep =
      k.gapBefore.length === 0
        ? k.before
        : delims.some(isSentenceDelim)
          ? ". "
          : (delims[0] ?? ", ");
    rest += `${sep}${k.text}`;
  });
  return { advice, rest: rest.trim() };
}
