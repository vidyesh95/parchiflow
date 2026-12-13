import { matchDrug } from "./drug-matcher";
import { findMatches } from "./lexicon";
import type { LexMatch } from "./lexicon";
import { capitalize, isNumberToken, normalize, tokenize } from "./normalize";
import { canonicalizeSchedule, findDuration } from "./schedule";
import type {
  DictationParse,
  DrugForm,
  FrequencyCode,
  LabTest,
  LangCode,
  MealTiming,
} from "./types";

type ParsedRow = DictationParse["rows"][number];

const DX_RE =
  /^\s*(?:the\s+)?(?:diagnosis|dx|nidan|निदान|डायग्नोसिस)\s*(?:is\b|hai\b|है|:|-)?\s*(.*)$/i;
const FORM_CUT_RE = /\b(?:tab|tablet|cap|capsule|syp|syrup|inj)\b/i;
const ADVISE_RE = /\b(?:advise|advice|suggest|investigations?)\b/i;
const TEST_SUFFIX_RE =
  /(?:test|tests|jaanch|jach|karwao|karao|karwana|karwa|kijiye|करवाओ|करवा|जांच)/;

/* ------------------------------------------------------------------ */
/* Labs                                                                */
/* ------------------------------------------------------------------ */

const LAB_RULES: [RegExp, string][] = [
  [/\bcbc\b|complete blood count|hemogram/, "CBC"],
  [/dengue|\bns ?1\b/, "Dengue NS1 Antigen"],
  [/pylori|pylory/, "H. pylori stool antigen"],
  [/widal/, "Widal test"],
  [/typhidot/, "Typhidot IgM"],
  [/\bmp\b|malaria|\bmprdt\b/, "Malaria parasite (MP) smear / RDT"],
  [/\blft\b|liver function/, "LFT"],
  [/\bkft\b|\brft\b|renal|kidney|creatinine/, "Kidney function test (KFT)"],
  [/urine/, "Urine routine & microscopy"],
  [/stool/, "Stool routine"],
  [/hba1c|\ba1c\b/, "HbA1c"],
  [/\bfbs\b|\bppbs\b|\brbs\b|blood sugar|\bsugar\b/, "Blood glucose (fasting / PP)"],
  [/\btsh\b|thyroid/, "TSH"],
  [/\becg\b|\bekg\b/, "ECG"],
  [/chest x ?ray|chest xray/, "Chest X-ray"],
  [/x ?ray/, "X-ray"],
  [/\busg\b|ultrasound|sonography/, "USG abdomen"],
  [/lipid/, "Lipid profile"],
  [/\besr\b/, "ESR"],
  [/\bcrp\b/, "CRP"],
  [/electrolyte/, "Serum electrolytes"],
  [/blood culture/, "Blood culture"],
  [/throat swab/, "Throat swab culture"],
];

function canonicalLab(chunk: string): string | null {
  const norm = normalize(chunk);
  if (!norm) return null;
  for (const [re, name] of LAB_RULES) if (re.test(norm)) return name;
  const tokens = tokenize(norm);
  const last = tokens[tokens.length - 1];
  if (last && (last === "test" || last === "profile") && tokens.length >= 2) {
    return capitalize(tokens.slice(0, -1).join(" ")) + " test";
  }
  return null;
}

function extractLabs(fragment: string): Omit<LabTest, "id">[] {
  const chunks = fragment
    .split(/,|&|\+|\band\b|\baur\b|\bani\b|और|आणि/i)
    .map((c) => c.trim())
    .filter(Boolean);
  const out: Omit<LabTest, "id">[] = [];
  for (const chunk of chunks) {
    const name = canonicalLab(chunk);
    if (name && !out.some((l) => l.name === name)) out.push({ name, rawText: chunk });
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Rows                                                                */
/* ------------------------------------------------------------------ */

function strengthFrom(tokens: string[], idx: number): number {
  const base = Number(tokens[idx]);
  const unit = tokens[idx + 1];
  if (unit === "mcg") return base / 1000;
  if (unit === "gm" || unit === "g") return base * 1000;
  return base;
}

function parseSegment(
  formTerm: DrugForm | null,
  segTokens: string[],
  rawText: string,
): ParsedRow | null {
  const matches = findMatches(segTokens);
  const claimed = new Set<number>();
  for (const m of matches) {
    if (
      m.entry.category === "frequency" ||
      m.entry.category === "meal" ||
      m.entry.category === "duration"
    ) {
      for (let i = m.start; i < m.end; i++) claimed.add(i);
    }
  }
  const genDur = findDuration(segTokens);
  if (genDur) for (let i = genDur.start; i < genDur.end; i++) claimed.add(i);
  const first = (cat: LexMatch["entry"]["category"]) =>
    matches.find((m) => m.entry.category === cat);

  // "once at bedtime": the bedtime phrase is the schedule, "once" is just how often.
  const freqs = matches.filter((m) => m.entry.category === "frequency");
  const hsOnly = freqs.every((m) => m.entry.term === "HS" || m.entry.term === "OD");
  const freqMatch = (hsOnly ? freqs.find((m) => m.entry.term === "HS") : undefined) ?? freqs[0];
  const mealMatch = first("meal");
  const durMatch = first("duration");

  // Name ends at the first strength number, schedule keyword, or "for".
  let nameEnd = segTokens.length;
  let strengthIdx = -1;
  for (let i = 0; i < segTokens.length; i++) {
    const tok = segTokens[i] ?? "";
    if (claimed.has(i) || tok === "for") {
      nameEnd = i;
      break;
    }
    if (isNumberToken(tok)) {
      strengthIdx = i;
      nameEnd = i;
      break;
    }
  }
  const nameTokens = segTokens.slice(0, nameEnd).filter((t) => t !== "mg");
  if (nameTokens.length === 0) return null;
  const strength = strengthIdx >= 0 ? strengthFrom(segTokens, strengthIdx) : null;
  const spoken = `${nameTokens.join(" ")}${strength !== null ? ` ${strength}` : ""}`;

  const match = matchDrug(spoken, formTerm ? { form: formTerm } : {});
  const drug = match.drug;
  const frequency = (freqMatch?.entry.term as FrequencyCode | undefined) ?? "OD";
  const meal = (mealMatch?.entry.term as MealTiming | undefined) ?? "any";
  const durationDays = durMatch ? Number(durMatch.entry.term) : genDur ? genDur.days : null;

  if (!drug) {
    return {
      drugId: null,
      rawText,
      form: formTerm ?? "Tab",
      brand: capitalize(nameTokens.join(" ")),
      generic: null,
      strengthMg: strength,
      frequency,
      durationDays,
      meal,
      brandPriceInr: null,
      genericPriceInr: null,
      confidence: match.confidence,
      source: "local",
    };
  }

  const generic = match.matchedBy === "generic";
  const strengthMg = strength ?? drug.strengthMg;
  const brand = generic
    ? `${capitalize(match.spokenName)}${strengthMg !== null ? ` ${strengthMg}` : ""}`
    : drug.brand;
  return {
    drugId: drug.id,
    rawText,
    form: drug.form,
    brand,
    generic: drug.generic,
    strengthMg,
    frequency,
    durationDays,
    meal,
    // A generic order carries no brand premium.
    brandPriceInr: generic ? drug.genericPriceInr : drug.brandPriceInr,
    genericPriceInr: drug.genericPriceInr,
    confidence: match.confidence,
    source: "local",
  };
}

/** Words that may open a bare spoken order ("Give paracetamol 650 ...", "Also cetirizine ..."). */
const ORDER_LEADS = new Set([
  "give",
  "prescribe",
  "prescribing",
  "start",
  "add",
  "also",
  "take",
  "continue",
  "put",
  "the",
  "a",
  "an",
  "him",
  "her",
  "to",
  "then",
  "and",
  "plus",
  "next",
  "ok",
  "okay",
  "please",
  "now",
  "so",
  "let",
  "s",
  "lets",
  "we",
  "will",
  "can",
  "rx",
  "patient",
  "doctor",
  "aur",
  "ani",
]);
/** Leads that make the line an order even with no schedule ("Add Dolo 650"). */
const ORDER_VERBS = new Set([
  "give",
  "prescribe",
  "prescribing",
  "start",
  "add",
  "also",
  "take",
  "continue",
  "put",
]);
const SEGMENT_SPLIT = new Set(["and", "aur", "ani", "plus", "also", "then"]);
/** First words that mean the line is not a drug name ("make it 5 days", "keep dolo for 3 days"). */
const NOT_A_DRUG = new Set([
  "make",
  "change",
  "set",
  "keep",
  "it",
  "that",
  "this",
  "line",
  "no",
  "not",
  "is",
  "are",
  "was",
  "has",
  "have",
  "had",
  "what",
  "when",
  "how",
  "for",
  "with",
  "increase",
  "reduce",
  "extend",
  "total",
  "mg",
  "ml",
  "after",
  "before",
  "every",
  "since",
  "from",
  "about",
  "around",
  "next",
  "last",
  "first",
  "second",
  "third",
  "only",
  "again",
  "same",
  "more",
]);

function splitSegments(tokens: string[]): string[][] {
  const segments: string[][] = [[]];
  for (const t of tokens) {
    if (SEGMENT_SPLIT.has(t)) segments.push([]);
    else segments[segments.length - 1]?.push(t);
  }
  return segments.filter((seg) => seg.length > 0);
}

function stripLeads(tokens: string[]): { tokens: string[]; verb: boolean } {
  let i = 0;
  let verb = false;
  while (i < tokens.length && ORDER_LEADS.has(tokens[i] ?? "")) {
    if (ORDER_VERBS.has(tokens[i] ?? "")) verb = true;
    i += 1;
  }
  return { tokens: tokens.slice(i), verb };
}

interface ScheduleEvidence {
  frequency: boolean;
  duration: boolean;
}

function scheduleEvidence(tokens: string[]): ScheduleEvidence {
  const matches = findMatches(tokens);
  return {
    frequency: matches.some((m) => m.entry.category === "frequency"),
    duration: matches.some((m) => m.entry.category === "duration") || findDuration(tokens) !== null,
  };
}

/**
 * No form word ("Dolo 650 TDS for 5 days", "Give paracetamol 650 three times a day", "Vitamin D3 60000
 * once a week for 8 weeks"). Known drugs are accepted with a schedule or an order verb. An unrecognised
 * drug-like line (strength plus a schedule, or frequency plus duration) becomes an unknown_drug row so
 * the doctor sees it instead of losing it.
 */
const UNITS = new Set(["mg", "ml", "mcg", "g", "gm", "gram", "grams", "iu", "unit", "units"]);

/**
 * A line that is nothing but a known medicine: name, optional strength / unit, optional meal timing
 * ("Azithromycin 500", "Cetirizine 10 mg", "Pan 40 before breakfast", "ORS"). Anything else in the
 * line ("Dolo 650 se aaram nahi hua") makes it conversation, not an order.
 */
function pureDrugRow(tokens: string[]): ParsedRow | null {
  const claimed = new Set<number>();
  for (const m of findMatches(tokens)) {
    if (m.entry.category === "meal") for (let i = m.start; i < m.end; i++) claimed.add(i);
  }
  const name = tokens.filter((t, i) => !claimed.has(i) && !isNumberToken(t) && !UNITS.has(t));
  if (name.length === 0 || name.length > 3 || NOT_A_DRUG.has(name[0] ?? "")) return null;
  const row = parseSegment(null, tokens, tokens.join(" "));
  if (!row || row.drugId === null || row.confidence < 0.85) return null;
  const m = matchDrug(name.join(" "));
  return m.drug !== null && m.confidence >= 0.85 ? row : null;
}

function parseBareRows(allTokens: string[]): ParsedRow[] {
  const ev = scheduleEvidence(allTokens);
  const { verb } = stripLeads(allTokens);
  const hasSchedule = ev.frequency || ev.duration;
  if (!hasSchedule && !verb) {
    // No schedule and no "give" / "add": only a line that is purely a known medicine counts.
    const rows = splitSegments(allTokens).map((seg) => pureDrugRow(stripLeads(seg).tokens));
    return rows.length > 0 && rows.every((r) => r !== null) ? (rows as ParsedRow[]) : [];
  }

  const rows: ParsedRow[] = [];
  for (const seg of splitSegments(allTokens)) {
    const body = stripLeads(seg).tokens;
    if (body.length === 0) continue;
    const row = parseSegment(null, body, body.join(" "));
    if (row && row.drugId !== null && row.confidence >= 0.75) rows.push(row);
  }
  if (rows.length > 0) return rows;

  // Unknown drug: needs real drug-like evidence, and a short plain name.
  const body = stripLeads(allTokens).tokens;
  const row = parseSegment(null, body, body.join(" "));
  if (!row || (row.drugId !== null && row.confidence >= 0.75)) return [];
  const nameTokens = row.brand.toLowerCase().split(" ");
  if (nameTokens.length > 3 || nameTokens.some((t) => !/^[a-z][a-z0-9]*$/.test(t))) return [];
  if (NOT_A_DRUG.has(nameTokens[0] ?? "")) return [];
  if (findMatches(nameTokens).length > 0) return []; // symptom / lexicon words, not a medicine
  const strong =
    (row.strengthMg !== null && (ev.frequency || ev.duration)) || (ev.frequency && ev.duration);
  return strong ? [row] : [];
}

const SCHEDULE_FILLER = new Set([
  "for",
  "a",
  "an",
  "day",
  "days",
  "time",
  "times",
  "daily",
  "of",
  "the",
  "x",
  "mg",
  "ml",
]);

/** True when the tokens say only how often / how long / when ("three times a day for 3 days"), no name. */
function isScheduleOnly(tokens: string[]): boolean {
  const claimed = new Set<number>();
  for (const m of findMatches(tokens)) {
    if (["frequency", "meal", "duration"].includes(m.entry.category)) {
      for (let i = m.start; i < m.end; i++) claimed.add(i);
    }
  }
  return tokens.every((t, i) => claimed.has(i) || isNumberToken(t) || SCHEDULE_FILLER.has(t));
}

function parseRows(fragment: string): ParsedRow[] {
  return parseRowTokens(canonicalizeSchedule(tokenize(normalize(fragment))));
}

function parseRowTokens(tokens: string[]): ParsedRow[] {
  if (tokens.length === 0) return [];
  const matches = findMatches(tokens);
  const forms = matches.filter((m) => m.entry.category === "form");
  // "Chlorpheniramine phenylephrine drops three times a day": a trailing "drops" is part of the name, not a
  // leading form word, so drop it and parse the rest ("Drops Otrivin ..." and "Eye drops X ..." keep working).
  const trailing = forms.findIndex((f, i) => {
    if (f.entry.term !== "Drops" || f.start === 0) return false;
    const next = forms[i + 1];
    return isScheduleOnly(tokens.slice(f.end, next ? next.start : tokens.length));
  });
  const tf = forms[trailing];
  if (tf) return parseRowTokens([...tokens.slice(0, tf.start), ...tokens.slice(tf.end)]);
  const rows: ParsedRow[] = [];

  if (forms.length === 0) return parseBareRows(tokens);

  forms.forEach((form, i) => {
    const next = forms[i + 1];
    const segTokens = tokens.slice(form.end, next ? next.start : tokens.length);
    const seg = [...segTokens];
    while (seg.length > 0 && ["and", "aur", "ani", "और", "आणि"].includes(seg[seg.length - 1] ?? ""))
      seg.pop();
    const row = parseSegment(
      form.entry.term as DrugForm,
      seg,
      `${form.phrase} ${seg.join(" ")}`.trim(),
    );
    if (row) rows.push(row);
  });
  return rows;
}

/** What a spoken line says about a prescription: used to tell an order from chatter. */
export function describeRx(text: string): {
  strength: boolean;
  frequency: boolean;
  duration: boolean;
} {
  const tokens = canonicalizeSchedule(tokenize(normalize(text)));
  const matches = findMatches(tokens);
  const claimed = new Set<number>();
  for (const m of matches) {
    if (["frequency", "meal", "duration"].includes(m.entry.category)) {
      for (let i = m.start; i < m.end; i++) claimed.add(i);
    }
  }
  const generic = findDuration(tokens);
  if (generic) for (let i = generic.start; i < generic.end; i++) claimed.add(i);
  const ev = scheduleEvidence(tokens);
  return {
    strength: tokens.some((t, i) => !claimed.has(i) && isNumberToken(t) && Number(t) > 0),
    ...ev,
  };
}

/** Frequency / duration spoken in a short edit ("twice a day", "5 days", "for a week"). */
export function extractSchedule(text: string): {
  frequency?: FrequencyCode;
  durationDays?: number;
} {
  const tokens = canonicalizeSchedule(tokenize(normalize(text)));
  const matches = findMatches(tokens);
  const freq = matches.find((m) => m.entry.category === "frequency");
  const generic = findDuration(tokens);
  const dur = matches.find((m) => m.entry.category === "duration");
  return {
    ...(freq ? { frequency: freq.entry.term as FrequencyCode } : {}),
    ...(dur
      ? { durationDays: Number(dur.entry.term) }
      : generic
        ? { durationDays: generic.days }
        : {}),
  };
}

/* ------------------------------------------------------------------ */

export function parseDictation(text: string, _lang: LangCode): DictationParse {
  const cleaned = text.replace(/\bh\.\s*pylori/gi, "H pylori");
  const sentences = cleaned
    .split(/[.?!।\n]+/)
    .map((s) => s.trim())
    .filter(Boolean);

  let diagnosis: string | null = null;
  const rows: ParsedRow[] = [];
  const labs: Omit<LabTest, "id">[] = [];
  const addLabs = (found: Omit<LabTest, "id">[]) => {
    for (const l of found) if (!labs.some((x) => x.name === l.name)) labs.push(l);
  };

  for (const sentence of sentences) {
    let work = sentence;

    // Split off "advise ..." so rows and labs in one sentence both parse.
    const adv = ADVISE_RE.exec(work);
    let labFragment: string | null = null;
    if (adv) {
      labFragment = work.slice(adv.index + adv[0].length);
      work = work.slice(0, adv.index);
    }

    const dx = DX_RE.exec(work);
    if (dx) {
      let rest = (dx[1] ?? "").trim();
      const cut = FORM_CUT_RE.exec(rest);
      const afterDx = cut ? rest.slice(cut.index) : "";
      if (cut) rest = rest.slice(0, cut.index);
      rest = rest.replace(/\s+(?:hai|है)\s*$/i, "").trim();
      if (rest) diagnosis = capitalize(rest);
      work = afterDx;
    }

    if (work.trim()) {
      const parsed = parseRows(work);
      if (parsed.length > 0) {
        rows.push(...parsed);
      } else if (!labFragment && TEST_SUFFIX_RE.test(normalize(work))) {
        // "CBC test karwao", "dengue NS1 karao"
        addLabs(extractLabs(work.replace(/\b(?:karwao|karao|karwana|kijiye)\b|करवाओ|करवा/gi, " ")));
      }
    }
    if (labFragment) addLabs(extractLabs(labFragment));
  }

  return { diagnosis, rows, labs };
}
