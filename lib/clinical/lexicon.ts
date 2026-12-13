import lexiconData from "@/data/lexicon.json";
import { capitalize, normalize, tokenize } from "./normalize";
import type { ConversationParse, LangCode, LexiconCategory, LexiconEntry, Speaker } from "./types";

const ENTRIES = lexiconData as unknown as LexiconEntry[];

interface CompiledPattern {
  entry: LexiconEntry;
  tokens: string[];
}

const PATTERNS: CompiledPattern[] = [];
for (const entry of ENTRIES) {
  for (const p of entry.patterns) {
    const tokens = tokenize(normalize(p));
    if (tokens.length > 0) PATTERNS.push({ entry, tokens });
  }
}
// Longest pattern first so "tez bukhar" beats "bukhar" and "subah khali pet" beats "subah".
const SORTED_PATTERNS = PATTERNS.toSorted((a, b) => b.tokens.length - a.tokens.length);

export interface LexMatch {
  entry: LexiconEntry;
  /** Token index of the first matched token. */
  start: number;
  /** Exclusive end token index. */
  end: number;
  /** The tokens that were matched. */
  phrase: string;
}

/**
 * Greedy longest-match, non-overlapping pattern search over normalized tokens.
 * Results are sorted by position. All categories compete for tokens jointly.
 */
export function findMatches(tokens: string[]): LexMatch[] {
  const used: boolean[] = tokens.map(() => false);
  const out: LexMatch[] = [];
  for (const p of SORTED_PATTERNS) {
    const len = p.tokens.length;
    for (let i = 0; i + len <= tokens.length; i++) {
      let ok = true;
      for (let j = 0; j < len; j++) {
        if (used[i + j] || tokens[i + j] !== p.tokens[j]) {
          ok = false;
          break;
        }
      }
      if (!ok) continue;
      for (let j = 0; j < len; j++) used[i + j] = true;
      out.push({
        entry: p.entry,
        start: i,
        end: i + len,
        phrase: tokens.slice(i, i + len).join(" "),
      });
    }
  }
  return out.toSorted((a, b) => a.start - b.start);
}

export function matchesOf(matches: LexMatch[], category: LexiconCategory): LexMatch[] {
  return matches.filter((m) => m.entry.category === category);
}

/* ------------------------------------------------------------------ */
/* Speaker heuristic                                                   */
/* ------------------------------------------------------------------ */

const DOCTOR_PHRASES: [RegExp, number][] = [
  [/(^|\s)(check kiya|check karo|check kar|check kela)(\s|$)/, 3],
  [/(^|\s)(do you|have you|are you|is there|any)(\s|$)/, 2],
  [/(^|\s)(kya|क्या|kay)(\s|$)/, 2],
  // Marathi questions: STT rarely adds "?", so the trailing question particle "का" carries it.
  [/(^|\s)(का|ka)$/, 3],
  [/(^|\s)(काय|किती|कधीपासून|kiti|kadhipasun)(\s|$)/, 2],
  [/(^|\s)(kab se|kitne|kitna|kaise|kaun)(\s|$)/, 1],
  // Tamil / Telugu / Kannada / Malayalam / Gujarati question words (STT rarely adds "?")
  [/(^|\s)(என்ன|எத்தனை|எப்போ|இருக்கா|இருக்கிறதா|உண்டா)(\s|$)/, 2],
  [/(^|\s)(ఏమి|ఎన్ని|ఉందా|అవుతుందా|వస్తుందా|ఉన్నాయా)(\s|$)/, 2],
  [/(^|\s)(ಏನು|ಎಷ್ಟು|ಇದೆಯಾ|ಇದೆಯೇ|ಆಗುತ್ತಾ|ಬರುತ್ತಾ)(\s|$)/, 2],
  [/(^|\s)(എന്ത്|എത്ര|ഉണ്ടോ)(\s|$)/, 2],
  [/(^|\s)(શું|કેટલા|કેટલી)(\s|$)/, 2],
  [/(^|\s)(diagnosis|prescription likho|parchi likho|write parchi)(\s|$)/, 3],
  [/(^|\s)(tab|cap|syp)\s/, 2],
  [/(^|\s)(bp check|bp)(\s|$)/, 1],
  // English instructions and examination requests (the doctor). "since when" must outweigh a
  // patient "since", so it carries 3 against the patient's 1.
  [/(^|\s)(since when|how many days|how long)(\s|$)/, 3],
  [/(^|\s)(open your|lie down|show me|let me)(\s|$)/, 3],
  [/(^|\s)(take|any other)(\s|$)/, 2],
];

const PATIENT_PHRASES: [RegExp, number][] = [
  [/(^|\s)(doctor sahib|doctor saab|doctor)(\s|$)/, 2],
  [/(^|\s)(hai|hain|है|आहे|aahe|hoto|hote|hoti|yetat|yeto|होतो|होते)(\s|$)/, 1],
  [/(^|\s)(ho raha|ho rahi|raha hai|rahi hai|हो रहा|हो रही)(\s|$)/, 1],
  [/(^|\s)(mala|mujhe|mera|meri|majha|मला|मुझे|मेरा|मेरी)(\s|$)/, 2],
  // "doctor" in Tamil / Telugu / Kannada / Malayalam / Gujarati script, and first-person words
  [/(^|\s)(டாக்டர்|டாக்டரே|டாக்டர்க்கு|డాక్టర్|ಡಾಕ್ಟರ್|ಡಾಕ್ಟ್ರೇ|ഡോക്ടർ|ഡോക്ടറേ|ડૉક્ટર|ડોક્ટર|ડોક્ટરસાહેબ)(\s|$)/, 2],
  [/(^|\s)(எனக்கு|నాకు|ನನಗೆ|എനിക്ക്|എനിക്ക|મને)(\s|$)/, 2],
  // English self-report. normalize() turns apostrophes into spaces ("i'm" -> "i m", "i've" -> "i ve").
  [/(^|\s)(i have|i am|i m|i ve|i was|i took|i m taking|it hurts|my)(\s|$)/, 2],
  [/(^|\s)since(\s|$)/, 1],
  // Hindi / Marathi self-report ("maine dolo li thi", "mi goli ghetli"); "khaya" alone can be the doctor's "kya khaya".
  [/(^|\s)(maine|li thi|le raha|le rahi)(\s|$)/, 2],
  [/(^|\s)(ghetli|ghetla|khaya|khayi)(\s|$)/, 1],
];

const NEGATION_WORDS =
  /(^|\s)(nahi|nahin|no|नहीं|नाही|not|இல்லை|இல்ல|இல்லே|లేదు|లేదండి|లేవు|ಇಲ್ಲ|ಇಲ್ಲಾ|ഇല്ല|ഇല്ലാ|નથી|ના|નહીં)(\s|$)/;

export function detectSpeaker(text: string): Speaker {
  const norm = normalize(text);
  let doctor = 0;
  let patient = 0;
  if (text.includes("?") || text.includes("？")) doctor += 3;
  if (/(^|\s)(koi|कोई)(\s|$)/.test(norm) && !NEGATION_WORDS.test(norm)) doctor += 2;
  for (const [re, w] of DOCTOR_PHRASES) if (re.test(norm)) doctor += w;
  for (const [re, w] of PATIENT_PHRASES) if (re.test(norm)) patient += w;
  return doctor > patient ? "doctor" : "patient";
}

/* ------------------------------------------------------------------ */
/* Conversation analysis                                               */
/* ------------------------------------------------------------------ */

const CONNECTORS = new Set([
  "ya",
  "or",
  "aur",
  "and",
  "ani",
  "va",
  "या",
  "और",
  "आणि",
  "व",
  "ki",
  "की",
]);

interface SymptomHit {
  match: LexMatch;
  clause: number;
  negated: boolean;
  durationDays?: number;
}

interface DurationHit {
  match: LexMatch;
  clause: number;
  days: number;
  attached: boolean;
}

function distance(sym: LexMatch, other: LexMatch): number {
  if (sym.end <= other.start) return other.start - sym.end;
  if (other.end <= sym.start) return sym.start - other.end;
  return 0;
}

function glossFor(
  hits: { term: string; durationDays?: number; negated: boolean }[],
): string | null {
  const positives: string[] = [];
  const negatives: string[] = [];
  for (const h of hits) {
    if (h.negated) {
      negatives.push(h.term.toLowerCase());
      continue;
    }
    let base = h.term;
    let suffix = "";
    const grade = /^High-grade (.+)$/i.exec(base);
    if (grade) {
      base = capitalize(grade[1] ?? base);
      suffix = " (high-grade)";
    }
    const dur = h.durationDays ? ` ×${h.durationDays} day${h.durationDays === 1 ? "" : "s"}` : "";
    positives.push(`${base}${dur}${suffix}`);
  }
  if (positives.length === 0 && negatives.length === 0) return null;
  const pos = positives
    .map((p, i) => (i === 0 ? p : p.charAt(0).toLowerCase() + p.slice(1)))
    .join(", ");
  const neg = negatives.length > 0 ? `no ${negatives.join(", ")}` : "";
  const joined = [pos, neg].filter(Boolean).join("; ");
  return capitalize(joined);
}

export function analyzeConversation(
  text: string,
  _lang: LangCode,
  speakerHint?: Speaker,
): ConversationParse {
  const speaker: Speaker =
    speakerHint && speakerHint !== "system" ? speakerHint : detectSpeaker(text);
  const clauses = text
    .split(/[,;.?!।\n]+/)
    .map((c) => c.trim())
    .filter(Boolean);

  const hits: SymptomHit[] = [];
  const durations: DurationHit[] = [];
  const askedKeys: string[] = [];

  clauses.forEach((clause, clauseIdx) => {
    const tokens = tokenize(normalize(clause));
    const matches = findMatches(tokens);
    const symptoms = matches.filter((m) => m.entry.category === "symptom");
    const negations = matches.filter((m) => m.entry.category === "negation");

    if (speaker === "doctor") {
      for (const m of matches) {
        if ((m.entry.category === "symptom" || m.entry.category === "command") && m.entry.key) {
          if (m.entry.category === "command" && !m.entry.term.startsWith("ask:")) continue;
          askedKeys.push(m.entry.key);
        }
      }
      return;
    }

    const local: SymptomHit[] = symptoms.map((match) => ({
      match,
      clause: clauseIdx,
      negated: false,
    }));

    for (const neg of negations) {
      // Preferred: negation follows its symptom ("ulti nahi", "ulti ya pet dard nahi").
      const before = local.filter((h) => h.match.end <= neg.start && neg.start - h.match.end <= 3);
      const nearest = before.length > 0 ? before[before.length - 1] : undefined;
      if (nearest) {
        nearest.negated = true;
        let cursor = nearest;
        for (;;) {
          const prev = local
            .toReversed()
            .find((h) => h !== cursor && h.match.end <= cursor.match.start);
          if (!prev) break;
          const between = tokens.slice(prev.match.end, cursor.match.start);
          if (between.length > 0 && !between.every((tok) => CONNECTORS.has(tok))) break;
          prev.negated = true;
          cursor = prev;
        }
        continue;
      }
      // Otherwise negation precedes ("no vomiting").
      const after = local.find((h) => h.match.start >= neg.end && h.match.start - neg.end <= 2);
      if (after) after.negated = true;
    }

    hits.push(...local);

    for (const d of matchesOf(matches, "duration")) {
      durations.push({ match: d, clause: clauseIdx, days: Number(d.entry.term), attached: false });
    }
  });

  if (speaker === "doctor") {
    return { speaker, gloss: null, symptoms: [], askedKeys: [...new Set(askedKeys)] };
  }

  // Attach each duration to the nearest symptom in the same clause.
  for (const d of durations) {
    const sameClause = hits.filter((h) => h.clause === d.clause && h.durationDays === undefined);
    let best: SymptomHit | undefined;
    let bestDist = Infinity;
    for (const h of sameClause) {
      const dist = distance(h.match, d.match);
      if (dist < bestDist) {
        best = h;
        bestDist = dist;
      }
    }
    if (best) {
      best.durationDays = d.days;
      d.attached = true;
    }
  }
  // Orphan durations ("bukhar hai, teen din se") attach to the latest symptom still without one.
  for (const d of durations.filter((x) => !x.attached)) {
    const candidates = hits.filter((h) => h.clause <= d.clause && h.durationDays === undefined);
    const last = candidates[candidates.length - 1];
    if (last) last.durationDays = d.days;
  }

  // De-duplicate by key + negation within the utterance.
  const seen = new Set<string>();
  const unique = hits.filter((h) => {
    const k = `${h.match.entry.key ?? h.match.entry.term}:${h.negated}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });

  const symptoms = unique.map((h) => ({
    key: h.match.entry.key ?? h.match.entry.term.toLowerCase().replace(/\s+/g, "_"),
    term: h.match.entry.term,
    source: h.match.phrase,
    ...(h.durationDays !== undefined ? { durationDays: h.durationDays } : {}),
    negated: h.negated,
  }));

  return {
    speaker,
    gloss: glossFor(
      unique.map((h) => ({
        term: h.match.entry.term,
        durationDays: h.durationDays,
        negated: h.negated,
      })),
    ),
    symptoms,
    askedKeys: [],
  };
}
