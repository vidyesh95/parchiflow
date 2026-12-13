import { DRUGS, extractNameAndStrength, getDrugById, matchDrug } from "@/lib/clinical/drug-matcher";
import { findMatches } from "@/lib/clinical/lexicon";
import { isNumberToken, normalize, tokenize } from "@/lib/clinical/normalize";
import { parseDictation } from "@/lib/clinical/rx-parser";
import { canonicalizeSchedule } from "@/lib/clinical/schedule";
import type { DrugRecord, PrescriptionRow, TranscriptLine } from "@/lib/clinical/types";
import type { VerifierCheck, VerifierResult } from "@/lib/contracts";
import type { VerifyInput } from "./types";

/**
 * Grounding verifier: every prescribed item must trace to something the DOCTOR
 * actually said. This is the hallucination guard for Gemini rows (and a
 * regression net for the local parser). Patient speech never grounds a
 * prescription: a patient (or an injected prompt) cannot prescribe.
 *
 * Pure and deterministic: it re-reads the transcript with the engine's own
 * normaliser, drug aliases and lexicon, independent of how the row was produced.
 */

interface Sentence {
  lineId: string;
  text: string; // normalized
  tokens: string[];
  /** Token indexes right after a form word ("tab", "cap", ...): where a drug name starts. */
  nameStarts: number[];
}

/** Tiny bounded memo: transcripts only grow, so the same sentences are re-verified on every change. */
function memo<K, V>(max: number): (key: K, make: () => V) => V {
  const cache = new Map<K, V>();
  return (key, make) => {
    const hit = cache.get(key);
    if (hit !== undefined) return hit;
    if (cache.size >= max) cache.clear();
    const v = make();
    cache.set(key, v);
    return v;
  };
}
const nameStartsMemo = memo<string, number[]>(500);
const segmentMemo = memo<string, Omit<Segment, "lineId">>(1000);
const fuzzyMemo = memo<string, string>(500); // spoken name -> molecule ("" when no confident match)
const labsMemo = memo<string, string[]>(200);

const DEFAULT_DETAIL = "not heard in transcript";
/** Matches below the engine's own low-confidence floor are not evidence. */
const FUZZY_FLOOR = 0.5;

/* ------------------------------------------------------------------ */
/* Transcript prep                                                     */
/* ------------------------------------------------------------------ */

function doctorLines(transcript: TranscriptLine[]): TranscriptLine[] {
  return transcript.filter((l) => l.speaker === "doctor" && !l.filtered);
}

function sentencesOf(lines: TranscriptLine[]): Sentence[] {
  const out: Sentence[] = [];
  for (const l of lines) {
    for (const part of l.text.split(/[.?!।\n]+/)) {
      const text = normalize(part);
      if (!text) continue;
      const tokens = tokenize(text);
      const nameStarts = nameStartsMemo(text, () => {
        const forms = findMatches(tokens).filter((m) => m.entry.category === "form");
        return forms.length > 0 ? forms.map((m) => m.end) : [0];
      });
      out.push({ lineId: l.id, text, tokens, nameStarts });
    }
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Drug names                                                          */
/* ------------------------------------------------------------------ */

const NAME_CACHE = new Map<string, string[]>();

/** All spoken names (brand, aliases, molecule) of every product sharing this molecule. */
function namesForMolecule(molecule: string): string[] {
  const cached = NAME_CACHE.get(molecule);
  if (cached) return cached;
  const names = new Set<string>([normalize(molecule.replace(/-/g, " "))]);
  for (const d of DRUGS) {
    if (d.molecule !== molecule) continue;
    names.add(extractNameAndStrength(d.brand).name);
    names.add(extractNameAndStrength(d.generic.split("+")[0] ?? d.generic).name);
    for (const a of d.aliases) names.add(extractNameAndStrength(a).name);
  }
  const out = [...names].filter((n) => n.length >= 2).toSorted((a, b) => b.length - a.length);
  NAME_CACHE.set(molecule, out);
  return out;
}

function drugOf(row: PrescriptionRow): DrugRecord | undefined {
  return (
    getDrugById(row.drugId) ??
    (row.drugId ? undefined : (matchDrug(row.rawText || row.brand).drug ?? undefined))
  );
}

function namesForRow(row: PrescriptionRow, drug: DrugRecord | undefined): string[] {
  if (drug) return namesForMolecule(drug.molecule);
  const n = extractNameAndStrength(row.brand || row.rawText).name;
  return n.length >= 2 ? [n] : [];
}

/** Token index of the first whole-word occurrence of `name` in `tokens`, or -1. */
function indexOfPhrase(tokens: string[], name: string, from = 0): number {
  const nt = name.split(" ");
  for (let i = from; i + nt.length <= tokens.length; i++) {
    if (nt.every((t, j) => tokens[i + j] === t)) return i;
  }
  return -1;
}

function firstMention(tokens: string[], names: string[], from = 0): number {
  let best = -1;
  for (const n of names) {
    const i = indexOfPhrase(tokens, n, from);
    if (i >= 0 && (best < 0 || i < best)) best = i;
  }
  return best;
}

/**
 * Fallback for mis-spelt / mis-heard names ("dollar 650"): the span after a form
 * word resolves, via the engine's own drug matcher, to the same molecule.
 */
function fuzzyMention(s: Sentence, drug: DrugRecord | undefined, from: number): number {
  if (!drug) return -1;
  for (const start of s.nameStarts) {
    if (start < from) continue;
    const { name } = extractNameAndStrength(s.tokens.slice(start).join(" "));
    if (!name) continue;
    const molecule = fuzzyMemo(name, () => {
      const m = matchDrug(name);
      return m.drug && m.confidence >= FUZZY_FLOOR ? m.drug.molecule : "";
    });
    if (molecule === drug.molecule) return start;
  }
  return -1;
}

function mentionStart(
  s: Sentence,
  names: string[],
  drug: DrugRecord | undefined,
  from = 0,
): number {
  const exact = firstMention(s.tokens, names, from);
  return exact >= 0 ? exact : fuzzyMention(s, drug, from);
}

/* ------------------------------------------------------------------ */
/* Row evidence                                                        */
/* ------------------------------------------------------------------ */

interface Segment {
  lineId: string;
  tokens: string[];
  strengths: number[];
  frequencies: string[];
  durations: number[];
}

function analyseSegment(lineId: string, tokens: string[]): Segment {
  return { lineId, ...segmentMemo(tokens.join(" "), () => analyseTokens(tokens)) };
}

function analyseTokens(spoken: string[]): Omit<Segment, "lineId"> {
  // Same shorthand the parser reads ("1-0-1", "morning and night", "when needed", "for a week").
  const tokens = canonicalizeSchedule(spoken);
  const matches = findMatches(tokens);
  const claimed = new Set<number>();
  const frequencies: string[] = [];
  const durations: number[] = [];
  for (const m of matches) {
    const cat = m.entry.category;
    if (cat !== "frequency" && cat !== "meal" && cat !== "duration") continue;
    for (let i = m.start; i < m.end; i++) claimed.add(i);
    if (cat === "frequency") frequencies.push(m.entry.term);
    if (cat === "duration") durations.push(Number(m.entry.term));
  }
  // "10 din" / "12 days" outside the lexicon's day list.
  const text = tokens.join(" ");
  for (const m of text.matchAll(/(\d+) (?:din|dinon|days?|divas|दिन|दिवस)(?: |$)/g))
    durations.push(Number(m[1]));
  for (const m of text.matchAll(
    /(\d+) (?:hafta|hafte|weeks?|saptah|हफ्ता|हफ्ते|आठवडा|आठवडे)(?: |$)/g,
  )) {
    durations.push(Number(m[1]) * 7);
  }

  const strengths: number[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i] ?? "";
    if (claimed.has(i) || !isNumberToken(tok)) continue;
    const unit = tokens[i + 1];
    const n = Number(tok);
    strengths.push(unit === "mcg" ? n / 1000 : unit === "gm" || unit === "g" ? n * 1000 : n);
  }
  for (const m of text.matchAll(/(\d+) (?:month|months|mahina|mahine)(?: |$)/g))
    durations.push(Number(m[1]) * 30);
  return { tokens: spoken, strengths, frequencies, durations };
}

/** Segments of doctor speech that talk about this row: from its drug name to the next row's drug name. */
function segmentsFor(
  row: PrescriptionRow,
  all: PrescriptionRow[],
  sentences: Sentence[],
): Segment[] {
  const drug = drugOf(row);
  const names = namesForRow(row, drug);
  if (names.length === 0) return [];
  const others = all
    .filter((o) => o.id !== row.id)
    .flatMap((o) => {
      const d = drugOf(o);
      return d && d.molecule === drug?.molecule ? [] : [{ names: namesForRow(o, d), d }];
    });
  const out: Segment[] = [];
  for (const s of sentences) {
    const start = mentionStart(s, names, drug);
    if (start < 0) continue;
    let end = s.tokens.length;
    for (const other of others) {
      const i = mentionStart(s, other.names, other.d, start + 1);
      if (i > start && i < end) end = i;
    }
    out.push(analyseSegment(s.lineId, s.tokens.slice(start, end)));
  }
  return out;
}

const cite = (lineIds: string[]): string[] => [...new Set(lineIds)];
const strengthEq = (a: number, b: number): boolean => Math.abs(a - b) < 1e-9;

/* ------------------------------------------------------------------ */
/* Checks                                                              */
/* ------------------------------------------------------------------ */

function rowChecks(
  row: PrescriptionRow,
  all: PrescriptionRow[],
  sentences: Sentence[],
  findings: VerifyInput["findings"] = [],
): VerifierCheck[] {
  // A row the assistant added through an ACCEPTED suggestion (swap / ORS) is grounded in that
  // decision, not in speech. A rule row without an accepted finding gets no exemption.
  if (row.source === "rule" && row.ruleId) {
    const ruleId = row.ruleId;
    if (findings.some((f) => f.ruleId === ruleId && f.status === "accepted")) {
      return [
        {
          id: `grounding:${row.id}:drug`,
          label: `${row.brand || row.rawText || "Row"}: drug`,
          ok: true,
          detail: `added by accepted suggestion (${ruleId})`,
          rowId: row.id,
        },
      ];
    }
  }
  const drug = drugOf(row);
  const name = row.brand || row.rawText || "Row";
  const segs = segmentsFor(row, all, sentences);
  const checks: VerifierCheck[] = [];
  const push = (field: string, label: string, hit: Segment | undefined, detail?: string): void => {
    checks.push({
      id: `grounding:${row.id}:${field}`,
      label: `${name}: ${label}`,
      ok: hit !== undefined,
      detail: hit ? (detail ?? `heard in line ${hit.lineId}`) : (detail ?? DEFAULT_DETAIL),
      rowId: row.id,
      ...(hit ? { transcriptLineIds: cite([hit.lineId]) } : {}),
    });
  };

  const named = segs[0];
  push("drug", "drug", named);

  if (row.strengthMg !== null) {
    const spokenNumbers = segs.some((s) => s.strengths.length > 0);
    const hit = segs.find((s) => s.strengths.some((n) => strengthEq(n, row.strengthMg as number)));
    // No number spoken at all: the engine's "standard strength" default for that product.
    const byDefault =
      !hit && !spokenNumbers && drug?.strengthMg === row.strengthMg ? named : undefined;
    const spoken = segs.flatMap((s) => s.strengths)[0];
    push(
      "strength",
      `strength ${row.strengthMg} mg`,
      hit ?? byDefault,
      hit
        ? undefined
        : byDefault
          ? `no strength spoken; standard ${row.strengthMg} mg for ${drug?.brand}`
          : spoken !== undefined
            ? `not heard in transcript (doctor said ${spoken})`
            : undefined,
    );
  }

  {
    const hit = segs.find((s) => s.frequencies.includes(row.frequency));
    const heard = segs.flatMap((s) => s.frequencies);
    push(
      "frequency",
      `frequency ${row.frequency}`,
      hit,
      hit
        ? undefined
        : heard.length > 0
          ? `not heard in transcript (doctor said ${heard[0]})`
          : `not heard in transcript (no frequency spoken)`,
    );
  }

  if (row.durationDays !== null) {
    const hit = segs.find((s) => s.durations.includes(row.durationDays as number));
    const heard = segs.flatMap((s) => s.durations)[0];
    push(
      "duration",
      `duration ${row.durationDays} days`,
      hit,
      hit
        ? undefined
        : heard !== undefined
          ? `not heard in transcript (doctor said ${heard} days)`
          : undefined,
    );
  }
  return checks;
}

function diagnosisCheck(diagnosis: string, sentences: Sentence[]): VerifierCheck {
  const want = tokenize(normalize(diagnosis));
  const hit = sentences.find((s) => want.length > 0 && want.every((t) => s.tokens.includes(t)));
  return {
    id: "grounding:diagnosis:diagnosis",
    label: `Diagnosis "${diagnosis}"`,
    ok: hit !== undefined,
    detail: hit ? `heard in line ${hit.lineId}` : DEFAULT_DETAIL,
    ...(hit ? { transcriptLineIds: [hit.lineId] } : {}),
  };
}

export function verifyGrounding(input: VerifyInput): VerifierResult {
  const lines = doctorLines(input.transcript);
  const sentences = sentencesOf(lines);
  const checks: VerifierCheck[] = [];

  for (const row of input.rows)
    checks.push(...rowChecks(row, input.rows, sentences, input.findings));

  if (input.diagnosis) checks.push(diagnosisCheck(input.diagnosis, sentences));

  if (input.labs.length > 0) {
    const heard = new Map<string, string>(); // lab name -> line id
    for (const l of lines) {
      const names = labsMemo(`${l.lang}|${l.text}`, () =>
        parseDictation(l.text, l.lang).labs.map((x) => x.name),
      );
      for (const name of names) if (!heard.has(name)) heard.set(name, l.id);
    }
    for (const lab of input.labs) {
      const lineId = heard.get(lab.name);
      checks.push({
        id: `grounding:${lab.id}:lab`,
        label: `Test ${lab.name}`,
        ok: lineId !== undefined,
        detail: lineId ? `heard in line ${lineId}` : DEFAULT_DETAIL,
        ...(lineId ? { transcriptLineIds: [lineId] } : {}),
      });
    }
  }

  return {
    name: "grounding",
    passed: checks.filter((c) => c.ok).length,
    total: checks.length,
    checks,
  };
}

/* ------------------------------------------------------------------ */
/* Cloud (Gemini) items: keep one only if the doctor said it           */
/* ------------------------------------------------------------------ */

const FILLER = new Set([
  "the", "and", "for", "with", "ko", "ki", "ka", "ke", "hai", "hain", "ho", "karo", "kar",
  "karna", "lena", "lo", "do", "de", "dena", "test", "tests", "antigen", "serum", "level",
  "levels", "count", "profile", "panel", "acute", "mild", "severe", "advice", "patient",
]);

/** Same word, tolerant of romanised spelling: equal, one edit apart (5+ letters), or a 5+ letter prefix. */
function looseWord(a: string, b: string): boolean {
  if (a === b) return true;
  const [s, l] = a.length <= b.length ? [a, b] : [b, a];
  if (s.length >= 5 && l.startsWith(s)) return true;
  if (s.length < 5 || l.length - s.length > 1) return false;
  // one substitution / insertion / deletion
  let i = 0;
  while (i < s.length && s[i] === l[i]) i++;
  if (s.length === l.length) return s.slice(i + 1) === l.slice(i + 1);
  return s.slice(i) === l.slice(i + 1);
}

function contentTokens(text: string): string[] {
  return tokenize(normalize(text)).filter((t) => t.length >= 2 && !FILLER.has(t) && !isNumberToken(t));
}

/** Share of `text`'s content words the doctor said in ONE line (0 when nothing to check). */
function bestCoverage(text: string, transcript: TranscriptLine[], skip?: Set<string>): number {
  const all = contentTokens(text);
  // Words too generic to ground on ("fever" alone must not back "dengue fever").
  const distinct = skip ? all.filter((t) => !skip.has(t)) : all;
  const want = distinct.length > 0 ? distinct : all;
  if (want.length === 0) return 0;
  let best = 0;
  for (const l of doctorLines(transcript)) {
    const have = tokenize(normalize(l.text));
    const hit = want.filter((w) => have.some((h) => looseWord(w, h))).length;
    best = Math.max(best, hit / want.length);
  }
  return best;
}

/** Did the doctor name this drug (brand, generic or molecule, tolerant of mis-spelling)? */
export function doctorSaidDrug(drugName: string, transcript: TranscriptLine[]): boolean {
  const drug = matchDrug(drugName).drug ?? undefined;
  const names = drug ? namesForMolecule(drug.molecule) : [extractNameAndStrength(drugName).name];
  const spoken = names.filter((n) => n.length >= 2);
  if (spoken.length === 0) return false;
  const sentences = sentencesOf(doctorLines(transcript));
  if (sentences.some((s) => mentionStart(s, spoken, drug) >= 0)) return true;
  // Unknown brand: one loose single-word match ("paracetamol" vs "paracetamole").
  if (drug) return false;
  return spoken.some(
    (n) => !n.includes(" ") && sentences.some((s) => s.tokens.some((t) => looseWord(n, t))),
  );
}

/** Did the doctor order this test? */
export function doctorSaidLab(name: string, transcript: TranscriptLine[]): boolean {
  const want = name.toLowerCase();
  for (const l of doctorLines(transcript)) {
    const names = labsMemo(`${l.lang}|${l.text}`, () =>
      parseDictation(l.text, l.lang).labs.map((x) => x.name),
    );
    if (names.some((n) => n.toLowerCase() === want)) return true;
  }
  return bestCoverage(name, transcript) >= 1;
}

/** Did the doctor say this advice? Most of its key words must sit in one doctor line. */
export function doctorSaidAdvice(spoken: string, transcript: TranscriptLine[]): boolean {
  return bestCoverage(spoken, transcript) >= 0.6;
}

const GENERIC_DX = new Set(["fever", "infection", "disease", "syndrome", "illness", "viral"]);

/** Did the doctor say this diagnosis? Half its key words in one line (English gloss of Hinglish). */
export function doctorSaidDiagnosis(diagnosis: string, transcript: TranscriptLine[]): boolean {
  return bestCoverage(diagnosis, transcript, GENERIC_DX) >= 0.5;
}
