import {
  allFlags,
  analyzeConversation,
  applyFlagOption,
  detectSpeaker,
  deleteLine,
  detectCommand,
  evaluateProtocols,
  hasOpenFlags,
  makeId,
  matchDrug,
  parseDictation,
  resolveByVoice,
  resolveFindingByVoice,
  resolveFindingAnswer,
  validateRows,
  secondOpinion,
  findingPrompt,
  getContraRule,
  isConsultFinding,
  findingAnchorRowId,
  alternativeAck,
  applicableAlternative,
} from "@/lib/clinical";
import {
  extractNameAndStrength,
  getDrugById,
  representativeForMolecule,
} from "@/lib/clinical/drug-matcher";
import { normalize } from "@/lib/clinical/normalize";
import { describeRx } from "@/lib/clinical/rx-parser";
import type { FindingSeverity, SecondOpinionFinding } from "@/lib/contracts";
import type {
  AdviceItem,
  ConversationParse,
  DictationParse,
  LabTest,
  LangCode,
  PrescriptionRow,
  SafetyFlag,
  SymptomChip,
  TranscriptLine,
} from "@/lib/clinical/types";
import type { LlmAnalysis } from "@/lib/clinical/schemas";
import { formatVisitDate } from "@/lib/visit/format";
import type { PreviousVisit } from "@/lib/visit/types";
import { VISIT_PREFIX } from "@/lib/visit/codec";
import { createInitialState } from "./initial";
import {
  COUNTDOWN_MS,
  type Stage,
  type WorkflowAction,
  type WorkflowEffect,
  type WorkflowState,
} from "./types";

/**
 * Single pipeline for mic, simulator and typed (Wispr Flow) input.
 *
 * Safety invariant: every row mutation goes through `validateRows` (directly or
 * via applyFlagOption/deleteLine). Commit is impossible while any flag is open.
 */

// Spoken strings must stay command- and answer-free ("confirm", "done", "yes", "no"...):
// the mic can hear them back.
export const REVIEW_PROMPT = "Prescription ready for your review, doctor.";
export const START_PROMPT = "Listening, doctor.";
export const NO_PREVIOUS_PROMPT = "No previous visit loaded. Scan the old parchi first.";
const LANG_NAMES: Record<LangCode, string> = {
  "en-IN": "English",
  "hi-IN": "Hindi",
  "mr-IN": "Marathi",
  "ta-IN": "Tamil",
  "gu-IN": "Gujarati",
  "te-IN": "Telugu",
  "kn-IN": "Kannada",
  "ml-IN": "Malayalam",
};
/** Spoken at sync; names the patient's family-instruction language. */
export function commitPrompt(lang: LangCode): string {
  return `Prescription synced. Family instructions are ready in ${LANG_NAMES[lang]}.`;
}
export const COMMIT_PROMPT = commitPrompt("en-IN");
/** Spoken once if the doctor has not answered an open question. */
export const REMINDER_AFTER_MS = 15_000;
export const reminderPrompt = (drug: string | null): string =>
  `Doctor, ${drug ?? "the suggestion"} is still on hold.`;

type EffectInput =
  | { type: "chime" }
  | { type: "speak"; text: string; lang: LangCode }
  | { type: "print" }
  | {
      type: "analyze";
      mode: "conversation" | "dictation";
      text: string;
      lang: LangCode;
      lineId?: string;
    };

function withEffects(state: WorkflowState, ...effects: EffectInput[]): WorkflowState {
  if (effects.length === 0) return state;
  const stamped = effects.map((e) => ({ ...e, id: makeId("fx") }) as WorkflowEffect);
  return { ...state, effects: [...state.effects, ...stamped] };
}

function addLang(langs: LangCode[], lang: LangCode): LangCode[] {
  return langs.includes(lang) ? langs : [...langs, lang];
}

/**
 * `resetLang` (new patient): clear the language lock, go back to auto mode and
 * English until the next patient's first non-English utterance. Otherwise the
 * same patient keeps their language state across a re-started consult.
 */
function freshConsult(prev: WorkflowState, now: number, resetLang = false): WorkflowState {
  const fresh = createInitialState();
  return {
    ...fresh,
    patient: resetLang ? { ...prev.patient, lang: fresh.patient.lang } : prev.patient,
    patientLangSource: resetLang ? "auto" : prev.patientLangSource,
    patientLangLocked: resetLang ? false : prev.patientLangLocked,
    engine: prev.engine,
    geminiModel: prev.geminiModel,
    stage: "LISTENING",
    consultStartedAt: now,
  };
}

/**
 * Auto mode: the first non-English conversation line fixes the patient's
 * language. Later lines (e.g. English from the doctor) never change it.
 * Manual picks always win. Only called during conversation (not DICTATING).
 */
function lockPatientLang(state: WorkflowState, line: TranscriptLine): WorkflowState {
  if (state.patientLangSource === "manual" || state.patientLangLocked) return state;
  if (line.lang === "en-IN") return state;
  return { ...state, patient: { ...state.patient, lang: line.lang }, patientLangLocked: true };
}

/* ------------------------------------------------------------------ */
/* Stage 1 merge                                                       */
/* ------------------------------------------------------------------ */

function mergeSymptoms(
  existing: SymptomChip[],
  found: ConversationParse["symptoms"],
  ts: number,
): SymptomChip[] {
  const next = [...existing];
  for (const s of found) {
    const idx = next.findIndex((c) => c.key === s.key);
    if (idx === -1) {
      next.push({ ...s, id: makeId("sx"), firstSeenTs: ts });
    } else {
      const cur = next[idx];
      next[idx] = {
        ...cur,
        // a later positive mention overrides an earlier negation and vice versa
        negated: s.negated,
        durationDays: s.durationDays ?? cur.durationDays,
        term: s.negated ? cur.term : s.term,
        source: s.source || cur.source,
      };
    }
  }
  return next;
}

function applyConversation(
  state: WorkflowState,
  parse: ConversationParse,
  ts: number,
): WorkflowState {
  const symptoms = mergeSymptoms(state.symptoms, parse.symptoms, ts);
  const askedKeys = Array.from(new Set([...state.askedKeys, ...parse.askedKeys]));
  const evaluation = evaluateProtocols(symptoms, new Set(askedKeys));
  return {
    ...state,
    symptoms,
    askedKeys,
    nudges: evaluation.nudges,
    differentials: evaluation.differentials,
  };
}

/* ------------------------------------------------------------------ */
/* Stage 2/3 helpers                                                   */
/* ------------------------------------------------------------------ */

const normAdvice = (t: string): string => normalize(t);

/** Add advice strings, skipping ones the parchi already has (case / punctuation-insensitive). */
function appendAdvice(
  state: WorkflowState,
  texts: string[],
  lineId: string | undefined,
  source: AdviceItem["source"],
): AdviceItem[] {
  const advice = [...state.advice];
  for (const text of texts) {
    const key = normAdvice(text);
    if (!key || advice.some((a) => normAdvice(a.text) === key)) continue;
    advice.push({ id: makeId("adv"), text, ...(lineId ? { lineId } : {}), source });
  }
  return advice;
}

function appendDictation(
  state: WorkflowState,
  parse: DictationParse,
  ctx: { lineId?: string; source?: AdviceItem["source"] } = {},
): WorkflowState {
  const base = state.rows.length;
  const newRows: PrescriptionRow[] = parse.rows.map((r, i) => ({
    ...r,
    id: makeId("rx"),
    line: base + i + 1,
    flags: [],
    confirmed: false,
  }));
  const labs: LabTest[] = [...state.labs];
  for (const l of parse.labs) {
    if (!labs.some((x) => x.name === l.name)) labs.push({ ...l, id: makeId("lab") });
  }
  return {
    ...state,
    diagnosis: parse.diagnosis ?? state.diagnosis,
    rows: validateRows([...state.rows, ...newRows], state.patient),
    labs,
    advice: parse.advice?.length
      ? appendAdvice(state, parse.advice, ctx.lineId, ctx.source ?? "voice")
      : state.advice,
  };
}

/** Does a parse add anything to the parchi (advice counts like a lab-only line)? */
const parseHasContent = (parse: DictationParse): boolean =>
  parse.rows.length > 0 ||
  parse.labs.length > 0 ||
  parse.diagnosis !== null ||
  (parse.advice?.length ?? 0) > 0;

/* ------------------------------------------------------------------ */
/* Follow-up: restore a scanned visit, repeat its medicines            */
/* ------------------------------------------------------------------ */

/** A scanned visit may replace the consult only before anything is on the parchi. */
export function canLoadPreviousVisit(state: WorkflowState): boolean {
  return (
    state.stage === "IDLE" ||
    state.stage === "COMMITTED" ||
    (state.stage === "LISTENING" && state.rows.length === 0)
  );
}

function loadPreviousVisit(state: WorkflowState, visit: PreviousVisit, now: number): WorkflowState {
  if (!canLoadPreviousVisit(state)) return state;
  // Like NEW_PATIENT (language lock cleared, back to auto), but the language is known from the paper.
  const fresh = freshConsult(state, now, true);
  const { weightKg: _w, uhid: _u, ...base } = createInitialState().patient;
  return {
    ...fresh,
    patient: {
      ...base,
      name: visit.name,
      age: visit.age,
      sex: visit.sex,
      ...(visit.weightKg !== undefined ? { weightKg: visit.weightKg } : {}),
      lang: visit.lang,
      uhid: visit.uhid,
      // The paper's QR does not carry ABHA or phone: never show the demo default for this patient.
      abhaId: null,
      phone: null,
    },
    patientLangLocked: visit.lang !== "en-IN",
    previousVisit: visit,
    lastCommand: "follow-up loaded",
  };
}

const REPEAT_STAGES: ReadonlySet<Stage> = new Set([
  "IDLE",
  "LISTENING",
  "DICTATING",
  "COUNTDOWN",
  "REVIEW",
]);

/** Medicines of `visit` not yet on the parchi (by drug id), in dictation-parse shape. */
export function repeatableMeds(state: WorkflowState, visit: PreviousVisit): DictationParse["rows"] {
  const present = new Set(
    state.rows.map((r) => r.drugId).filter((id): id is string => Boolean(id)),
  );
  const rows: DictationParse["rows"] = [];
  const when = formatVisitDate(visit.date);
  for (const m of visit.meds) {
    const d = getDrugById(m.drugId);
    if (!d || present.has(d.id)) continue;
    present.add(d.id);
    const days = m.durationDays ? ` ${m.durationDays} day${m.durationDays === 1 ? "" : "s"}` : "";
    rows.push({
      drugId: d.id,
      rawText: `Repeat from ${when || "last visit"}: ${d.brand} ${m.frequency}${days}`,
      form: d.form,
      brand: d.brand,
      generic: d.generic,
      strengthMg: d.strengthMg,
      frequency: m.frequency,
      durationDays: m.durationDays,
      meal: m.meal,
      brandPriceInr: d.brandPriceInr,
      genericPriceInr: d.genericPriceInr,
      confidence: 1,
      source: "local",
    });
  }
  return rows;
}

/**
 * Re-prescribe the loaded visit through the dictation path: appendDictation + settle, so validateRows
 * and the Second Opinion rules re-check every medicine against TODAY's patient. No analyze effect.
 */
function repeatPrevious(
  prev: WorkflowState,
  now: number,
  visit: PreviousVisit | null = prev.previousVisit,
): WorkflowState {
  if (!visit || visit.meds.length === 0 || !REPEAT_STAGES.has(prev.stage)) return prev;
  const rows = repeatableMeds(prev, visit);
  if (rows.length === 0) return prev;
  let state = prev;
  if (state.stage === "IDLE") {
    state = withEffects(
      { ...freshConsult(state, now), previousVisit: visit },
      { type: "speak", text: START_PROMPT, lang: "en-IN" },
    );
  }
  if (state.stage === "LISTENING") {
    state = withEffects(
      { ...state, stage: "DICTATING", countdownDeadline: null },
      { type: "chime" },
    );
  }
  return settle(
    appendDictation({ ...state, lastCommand: "repeat" }, { diagnosis: null, rows, labs: [] }),
    now,
  );
}

/* ------------------------------------------------------------------ */
/* Second Opinion                                                      */
/* ------------------------------------------------------------------ */

const FINDING_STAGES: ReadonlySet<Stage> = new Set([
  "DICTATING",
  "COUNTDOWN",
  "REVIEW",
  "SAFETY_HOLD",
]);
const SEVERITY_RANK: Record<FindingSeverity, number> = { critical: 0, major: 1, minor: 2 };

function sortFindings(fs: SecondOpinionFinding[]): SecondOpinionFinding[] {
  return fs.toSorted(
    (a, b) =>
      SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity] ||
      a.ruleId.localeCompare(b.ruleId) ||
      a.id.localeCompare(b.id),
  );
}

/**
 * Recomputes findings from the live consult. Resolved findings keep their
 * status/reason/time (and are retained as history once the cause is gone, e.g.
 * after the offending row was deleted). Consult-level findings (missing test /
 * drug) only appear from REVIEW onward, and then stay while they still apply.
 */
function refreshFindings(state: WorkflowState, opts: { consult?: boolean } = {}): WorkflowState {
  if (!FINDING_STAGES.has(state.stage)) return state;
  const includeConsult =
    opts.consult === true || state.stage === "REVIEW" || state.findings.some(isConsultFinding);
  const computed = secondOpinion({
    symptoms: state.symptoms,
    differentials: state.differentials,
    diagnosis: state.diagnosis,
    rows: state.rows,
    labs: state.labs,
    patient: state.patient,
    transcript: state.transcript,
  }).filter((f) => includeConsult || !isConsultFinding(f));
  const prev = new Map(state.findings.map((f) => [f.id, f]));
  const merged = computed.map((f) => {
    const old = prev.get(f.id);
    if (!old || old.status === "open") return f;
    return {
      ...f,
      status: old.status,
      ...(old.overrideReason !== undefined ? { overrideReason: old.overrideReason } : {}),
      ...(old.resolvedAt !== undefined ? { resolvedAt: old.resolvedAt } : {}),
    };
  });
  const history = state.findings.filter(
    (f) => f.status !== "open" && !computed.some((c) => c.id === f.id),
  );
  const findings = sortFindings([...merged, ...history]);
  return JSON.stringify(findings) === JSON.stringify(state.findings)
    ? state
    : { ...state, findings };
}

const openFindings = (state: WorkflowState): SecondOpinionFinding[] =>
  state.findings.filter((f) => f.status === "open");
const openCriticals = (state: WorkflowState): SecondOpinionFinding[] =>
  openFindings(state).filter((f) => f.severity === "critical");
const isBlocked = (state: WorkflowState): boolean =>
  hasOpenFlags(state.rows) || openCriticals(state).length > 0;

function moleculeName(molecule: string): string {
  const s = molecule.replace(/-/g, " ");
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function findingDrugName(state: WorkflowState, f: SecondOpinionFinding): string | null {
  const row = state.rows.find((r) => r.id === findingAnchorRowId(f));
  if (!row) return null;
  const molecule = getDrugById(row.drugId)?.molecule;
  return molecule ? moleculeName(molecule) : row.brand;
}

function promptForFinding(state: WorkflowState, f: SecondOpinionFinding): string {
  const fever = state.symptoms.find((x) => x.key === "fever" && !x.negated);
  return findingPrompt(f, findingDrugName(state, f) ?? "This medicine", {
    age: state.patient.age,
    days: fever?.durationDays ?? null,
    labs: getContraRule(f.ruleId)?.trigger.expects ?? [],
    rxMolecules: [...rowMolecules(state.rows)],
    scope: state,
  });
}

/** Spoken acknowledgement once the doctor has decided. `after` is the state after any accept. */
function ackFor(
  before: WorkflowState,
  after: WorkflowState,
  f: SecondOpinionFinding,
  decision: "accept" | "override",
  reason: string,
): string {
  if (decision === "override") {
    const drug = findingDrugName(before, f);
    const why = reason.trim() ? "; your reason is logged" : "";
    return drug ? `Understood. ${drug} stays${why}.` : `Understood${why || ". Noted"}.`;
  }
  const rule = getContraRule(f.ruleId);
  const kind = rule?.kind;
  if (kind === "missing_test") return "Ordered.";
  if (kind === "missing_drug") return "ORS is on the prescription.";
  const alt = applicableAlternative(rule, before.patient.age, before);
  if (alt) {
    const covered = rowMolecules(before.rows).has(alt.drug.molecule);
    if (!covered) return `Swapped. ${alternativeAck(alt, FREQUENCY_WORDS[alt.frequency] ?? "")}.`;
    return `Dropped. ${moleculeName(alt.drug.molecule)} stays for ${alt.covers ? alt.covers.replace(/^the /, "") : "the same use"}.`;
  }
  return rule?.ackHint ? `Dropped. ${rule.ackHint}` : "Dropped.";
}

const FREQUENCY_WORDS: Record<string, string> = {
  OD: "once a day",
  BD: "twice a day",
  TDS: "three times a day",
  QID: "four times a day",
  HS: "at bedtime",
  SOS: "when needed",
  WEEKLY: "once a week",
};

/* Asked-question state ------------------------------------------------ */

const NOT_ASKED = {
  askedFindingId: null,
  askedAt: null,
  askedEffectId: null,
  answerFallbackAt: null,
  answerOpenAt: null,
  reminded: false,
} as const;

/** The finding the assistant is currently waiting on, if it is still open. */
function askedFinding(state: WorkflowState): SecondOpinionFinding | undefined {
  if (state.askedFindingId === null) return undefined;
  return state.findings.find((f) => f.id === state.askedFindingId && f.status === "open");
}

function clearStaleAsked(state: WorkflowState): WorkflowState {
  return state.askedFindingId !== null && !askedFinding(state) ? { ...state, ...NOT_ASKED } : state;
}

/**
 * Rows whose open critical finding would drop the row on accept. Safety flags on
 * those rows are not announced separately: the finding is asked first, and
 * accepting it removes the row together with all its flags.
 */
function coveredRowIds(state: WorkflowState): Set<string> {
  const ids = new Set<string>();
  for (const f of openCriticals(state)) {
    const kind = getContraRule(f.ruleId)?.kind;
    const rowId = findingAnchorRowId(f);
    if (rowId && kind !== "missing_test" && kind !== "missing_drug") ids.add(rowId);
  }
  return ids;
}

const IDENTITY_KINDS: ReadonlySet<string> = new Set(["low_confidence", "lasa", "unknown_drug"]);

/**
 * Open "which medicine is this?" flags (stage A). While any is open no Second Opinion
 * question is asked: the finding is only worded and asked once the rows are settled.
 * Flags on rows an open critical would drop anyway do not count (the finding goes first).
 */
function openIdentityFlags(state: WorkflowState) {
  const covered = coveredRowIds(state);
  return allFlags(state.rows).filter((f) => IDENTITY_KINDS.has(f.kind) && !covered.has(f.rowId));
}

/** Window fallback + one-shot reminder; runs on every TICK. */
function tickAsked(state: WorkflowState, now: number): WorkflowState {
  const asked = askedFinding(state);
  if (!asked) return clearStaleAsked(state);
  if (state.answerOpenAt === null) {
    return state.answerFallbackAt !== null && now >= state.answerFallbackAt
      ? { ...state, answerOpenAt: now }
      : state;
  }
  if (!state.reminded && now - state.answerOpenAt >= REMINDER_AFTER_MS) {
    return withEffects(
      { ...state, reminded: true },
      { type: "speak", text: reminderPrompt(findingDrugName(state, asked)), lang: "en-IN" },
    );
  }
  return state;
}

/** Findings changed (symptoms / labs / patient) without a row change: refresh and hold if a critical appeared. */
function reconcile(state: WorkflowState, now: number): WorkflowState {
  const next = refreshFindings(state);
  if (!FINDING_STAGES.has(next.stage)) return next;
  const blocked = isBlocked(next);
  return blocked || next.stage === "SAFETY_HOLD" ? settle(next, now) : next;
}

function applyAccept(state: WorkflowState, f: SecondOpinionFinding): WorkflowState {
  const rule = getContraRule(f.ruleId);
  if (!rule) return state;
  switch (rule.kind) {
    case "missing_test": {
      const labs = [...state.labs];
      for (const name of rule.trigger.expects ?? []) {
        if (!labs.some((l) => l.name.toLowerCase() === name.toLowerCase())) {
          labs.push({ id: makeId("lab"), name, rawText: name });
        }
      }
      return { ...state, labs };
    }
    case "missing_drug": {
      const rows = [...state.rows];
      for (const molecule of rule.trigger.expects ?? []) {
        const drug = representativeForMolecule(molecule);
        if (!drug || rows.some((r) => getDrugById(r.drugId)?.molecule === molecule)) continue;
        rows.push({
          id: makeId("rx"),
          line: rows.length + 1,
          drugId: drug.id,
          rawText: `${drug.brand} as directed for 3 days`,
          form: drug.form,
          brand: drug.brand,
          generic: drug.generic,
          strengthMg: drug.strengthMg,
          frequency: "SOS", // "as directed"
          durationDays: 3,
          meal: "any",
          brandPriceInr: drug.brandPriceInr,
          genericPriceInr: drug.genericPriceInr,
          confidence: 1,
          source: "rule",
          ruleId: rule.id,
          flags: [],
          confirmed: false,
        });
      }
      return { ...state, rows: validateRows(rows, state.patient) };
    }
    default: {
      // drug_disease / age / allergy / stewardship: delete the offending row;
      // drug_drug: the id's row is the later (anchored) row of the pair.
      const row = state.rows.find((r) => r.id === findingAnchorRowId(f));
      if (!row) return state;
      // Safer alternative not yet on the Rx: swap the row in place (same line and duration).
      const alt = applicableAlternative(rule, state.patient.age, state);
      if (alt && !rowMolecules(state.rows).has(alt.drug.molecule)) {
        const swapped: PrescriptionRow = {
          ...row,
          drugId: alt.drug.id,
          rawText: `${alt.drug.form} ${alt.drug.brand}`,
          form: alt.drug.form,
          brand: alt.drug.brand,
          generic: alt.drug.generic,
          strengthMg: alt.drug.strengthMg,
          frequency: alt.frequency,
          meal: alt.meal ?? "any",
          durationDays: alt.durationDays ?? row.durationDays,
          brandPriceInr: alt.drug.brandPriceInr,
          genericPriceInr: alt.drug.genericPriceInr,
          confidence: 1,
          source: "rule",
          ruleId: rule.id,
          flags: [],
          confirmed: false,
        };
        return {
          ...state,
          rows: validateRows(
            state.rows.map((r) => (r.id === row.id ? swapped : r)),
            state.patient,
          ),
        };
      }
      return { ...state, rows: deleteLine(state.rows, row.line, state.patient) };
    }
  }
}

function resolveFinding(
  state: WorkflowState,
  findingId: string,
  decision: "accept" | "override",
  reason: string,
  now: number,
): WorkflowState {
  if (!FINDING_STAGES.has(state.stage)) return state;
  const f = state.findings.find((x) => x.id === findingId && x.status === "open");
  if (!f) return state;
  const acted = decision === "accept" ? applyAccept(state, f) : state;
  const resolved: SecondOpinionFinding =
    decision === "accept"
      ? { ...f, status: "accepted", resolvedAt: now }
      : { ...f, status: "overridden", overrideReason: reason.trim(), resolvedAt: now };
  const ack = ackFor(state, acted, f, decision, reason);
  return settleKeepReview(
    withEffects(
      {
        ...acted,
        findings: acted.findings.map((x) => (x.id === f.id ? resolved : x)),
        lastCommand: decision === "accept" ? "accept" : "override",
        // Any tap / answer ends the reminder; resolving the asked question clears it.
        ...(state.askedFindingId === f.id ? NOT_ASKED : { reminded: true }),
      },
      { type: "speak", text: ack, lang: "en-IN" },
    ),
    now,
  );
}

/**
 * After any prescription change: open flags → SAFETY_HOLD (ring frozen, prompt
 * spoken once per flag); otherwise restart the 5 s silence ring (if rows exist).
 */
function settle(prev: WorkflowState, now: number): WorkflowState {
  if (prev.stage === "COMMITTED" || prev.stage === "IDLE" || prev.stage === "LISTENING")
    return prev;
  let state = clearStaleAsked(refreshFindings(prev));
  const criticals = openCriticals(state);
  // Two-stage hold: while a medicine is unidentified no finding is asked. A question that was
  // already asked is withdrawn (and re-asked once the identity flags are settled).
  const identityOpen = openIdentityFlags(state).length > 0;
  if (identityOpen && state.askedFindingId !== null) {
    const withdrawn = state.askedFindingId;
    state = {
      ...state,
      ...NOT_ASKED,
      announcedFindingIds: state.announcedFindingIds.filter((id) => id !== withdrawn),
    };
  }

  if (hasOpenFlags(state.rows) || criticals.length > 0) {
    const covered = coveredRowIds(state);
    const freshFlag = allFlags(state.rows).find(
      (f) => !state.announcedFlagIds.includes(f.id) && !covered.has(f.rowId),
    );
    // One question at a time: the next critical waits until the asked one is answered.
    const freshFinding =
      state.askedFindingId === null && !identityOpen
        ? criticals.find((f) => !state.announcedFindingIds.includes(f.id))
        : undefined;
    const frozenRemainingMs =
      state.stage === "SAFETY_HOLD"
        ? state.frozenRemainingMs
        : state.countdownDeadline !== null
          ? Math.max(0, state.countdownDeadline - now)
          : COUNTDOWN_MS;
    // One prompt per settle: a flag first, then (once resolved) the finding.
    const spoken = freshFlag ? null : freshFinding;
    const next: WorkflowState = {
      ...state,
      stage: "SAFETY_HOLD",
      countdownDeadline: null,
      frozenRemainingMs,
      announcedFlagIds: freshFlag
        ? [...state.announcedFlagIds, freshFlag.id]
        : state.announcedFlagIds,
      announcedFindingIds: spoken
        ? [...state.announcedFindingIds, spoken.id]
        : state.announcedFindingIds,
    };
    if (freshFlag) {
      return withEffects(
        next,
        { type: "chime" },
        { type: "speak", text: freshFlag.prompt, lang: "en-IN" },
      );
    }
    if (!spoken) return next;
    const question = promptForFinding(next, spoken);
    const asked = withEffects(
      next,
      { type: "chime" },
      { type: "speak", text: question, lang: "en-IN" },
    );
    return {
      ...asked,
      askedFindingId: spoken.id,
      askedAt: now,
      askedEffectId: asked.effects[asked.effects.length - 1]?.id ?? null,
      answerFallbackAt: now + Math.max(1000, 60 * question.length),
      answerOpenAt: null,
      reminded: false,
    };
  }

  if (state.rows.length === 0) {
    return { ...state, stage: "DICTATING", countdownDeadline: null, frozenRemainingMs: null };
  }
  return {
    ...state,
    stage: "COUNTDOWN",
    countdownDeadline: now + COUNTDOWN_MS,
    frozenRemainingMs: null,
  };
}

/** Like settle(), but a parchi already in REVIEW stays in REVIEW (no auto countdown after a delete). */
function settleKeepReview(state: WorkflowState, now: number): WorkflowState {
  const next = settle(state, now);
  if (state.stage === "REVIEW" && next.stage === "COUNTDOWN") {
    return { ...next, stage: "REVIEW", countdownDeadline: null, frozenRemainingMs: null };
  }
  return next;
}

/**
 * Silence / "Done parchi": ask the doctor to confirm before syncing. Open flags
 * keep the existing hold behaviour (via tryCommit). The prompt is emitted once
 * per entry into REVIEW.
 */
function enterReview(state: WorkflowState, now: number): WorkflowState {
  if (state.stage === "REVIEW") return state;
  if (isBlocked(state)) return tryCommit(state, now);
  if (state.rows.length === 0 && state.labs.length === 0) return state;
  return withEffects(
    refreshFindings({
      ...state,
      stage: "REVIEW",
      countdownDeadline: null,
      frozenRemainingMs: null,
    }),
    { type: "chime" },
    { type: "speak", text: REVIEW_PROMPT, lang: "en-IN" },
  );
}

function tryCommit(prev: WorkflowState, now: number): WorkflowState {
  let state = refreshFindings(prev);
  if (isBlocked(state)) {
    // Re-announce the first open flag; commit stays blocked. Findings are
    // spoken once (settle), so a repeated Confirm stays silent for them.
    const covered = coveredRowIds(state);
    const first = allFlags(state.rows).find((f) => !covered.has(f.rowId));
    const held = settle(
      { ...state, stage: state.stage === "SAFETY_HOLD" ? state.stage : "DICTATING" },
      now,
    );
    return first ? withEffects(held, { type: "speak", text: first.prompt, lang: "en-IN" }) : held;
  }
  if (state.rows.length === 0 && state.labs.length === 0) return state;
  // Consult-level findings (missing test / drug) are recorded at sign-off; they never block.
  state = refreshFindings(state, { consult: true });
  return withEffects(
    {
      ...state,
      stage: "COMMITTED",
      committedAt: now,
      countdownDeadline: null,
      frozenRemainingMs: null,
    },
    { type: "chime" },
    { type: "speak", text: commitPrompt(state.patient.lang), lang: "en-IN" },
    { type: "print" },
  );
}

/* ------------------------------------------------------------------ */
/* Utterance handling                                                  */
/* ------------------------------------------------------------------ */

const RX_LEAD =
  /^(?:diagnosis|provisional diagnosis|dx|tab|tablet|tabs|cap|capsule|syrup|syp|inj|injection|advise|advice|suggest|investigations|rx|prescribe)\b/;

/** First-person / past-tense history ("I took Dolo", "was given", "kha raha tha"): the patient's, never an order. */
const HISTORY_RE =
  /\b(?:i|i'm|im|i've|ive|my|maine|mujhe|mera|meri|taking|took|taken|had|liya|li thi|le raha|le rahi|kha raha|kha rahi|khaya|khayi|di thi|diya tha|diya thi|di gayi|was given|were given|been taking|have been|(?:was|is|were) on)\b/;
const QUESTION_RE =
  /\?\s*$|^(?:do|did|does|have|has|are|is|was|were|any|kya|kab|kitne|how|what|which|when|why|should)\b/;
/** An order opens with a prescribing verb or form word ("Give ...", "Also ...", "Syrup ..."). */
const ORDER_VERB_LEAD =
  /^(?:(?:ok|okay|so|now|please|and|then|doctor)\s+)*(?:give|prescribe|start|add|also|take|continue|put|tab|tablet|tabs|cap|capsule|syrup|syp|inj|injection|rx|let's prescribe)\b/;

export function looksLikeRxLine(
  text: string,
  lang: TranscriptLine["lang"],
  opts: { patientFixed?: boolean } = {},
): boolean {
  const n = text
    .trim()
    .toLowerCase()
    .replace(/^[^a-z]+/, "");
  if (RX_LEAD.test(n)) {
    const parse = parseDictation(text, lang);
    if (parse.rows.length > 0 || parse.labs.length > 0 || parse.diagnosis !== null) return true;
  }
  return !opts.patientFixed && looksLikeImplicitRx(text, lang);
}

/**
 * Plain-English / Hinglish order with no magic words ("Give paracetamol 650 three times a day for
 * 3 days", "Dolo 650 din mein teen baar khane ke baad paanch din"): a known drug matched with good
 * confidence AND (an order verb, or at least two of strength / frequency / duration). History speech
 * and questions never qualify.
 */
function looksLikeImplicitRx(text: string, lang: TranscriptLine["lang"]): boolean {
  const n = text
    .trim()
    .toLowerCase()
    .replace(/^[^a-z]+/, "");
  if (!n || HISTORY_RE.test(n) || QUESTION_RE.test(n)) return false;
  const known = parseDictation(text, lang).rows.some(
    (r) => r.drugId !== null && r.confidence >= 0.85,
  );
  if (!known) return false;
  if (ORDER_VERB_LEAD.test(n)) return true;
  const ev = describeRx(text);
  return [ev.strength, ev.frequency, ev.duration].filter(Boolean).length >= 2;
}

/** A typed line that adds something to the parchi: a medicine (bare names included), a test or a diagnosis. */
export function isTypedOrder(text: string, lang: TranscriptLine["lang"]): boolean {
  const n = text.trim().toLowerCase();
  if (!n || QUESTION_RE.test(n) || HISTORY_RE.test(n)) return false;
  const parse = parseDictation(text, lang);
  return (
    parse.rows.some((r) => r.drugId !== null) ||
    (RX_LEAD.test(n) && (parse.labs.length > 0 || parse.diagnosis !== null))
  );
}

/** Rows that are the drug the doctor named (brand or molecule; unknown medicines by spoken name). */
function rowsNamed(rows: PrescriptionRow[], name: string): PrescriptionRow[] {
  const m = matchDrug(name);
  const known = m.drug !== null && m.confidence >= 0.75 ? m.drug : null;
  return rows.filter((r) => {
    if (known) {
      const d = getDrugById(r.drugId) ?? matchDrug(r.brand).drug;
      if (d?.molecule === known.molecule) return true;
    }
    return m.spokenName !== "" && extractNameAndStrength(r.brand).name === m.spokenName;
  });
}

const WHICH_LINE_PROMPT = "Which line? Say, delete line 2.";
const REOPENED_PROMPT = "Parchi reopened. Go ahead, doctor.";

const capitalizeFirst = (t: string): string => (t ? t[0]!.toUpperCase() + t.slice(1) : t);

/** "1", "1 and 3", "1, 3 and 4". */
function listNumbers(ns: number[]): string {
  if (ns.length <= 1) return String(ns[0] ?? "");
  return `${ns.slice(0, -1).join(", ")} and ${ns[ns.length - 1]}`;
}

/**
 * "Delete line 5, 4, 3 and 1": delete every line that exists (highest first, so the numbering of
 * the rest does not shift underneath), and say what happened, including lines that do not exist.
 * No number at all ("delete the line") asks which one.
 */
const spokenResult = (text: string) => ({ type: "speak" as const, text, lang: "en-IN" as const });

function deleteLinesByVoice(
  state: WorkflowState,
  wanted: number[],
  now: number,
  // Scripted simulator demos play their own recorded audio: they stay silent here.
  aloud: boolean,
): WorkflowState {
  const speak = (text: string) => (aloud ? [spokenResult(text)] : []);
  const asked = [...new Set(wanted.filter((n) => n >= 1))];
  if (asked.length === 0) return withEffects(state, ...speak(WHICH_LINE_PROMPT));
  const existing = new Set(state.rows.map((r) => r.line));
  const hit = asked.filter((n) => existing.has(n)).toSorted((a, b) => b - a);
  const miss = asked.filter((n) => !existing.has(n));
  let rows = state.rows;
  for (const n of hit) rows = deleteLine(rows, n, state.patient);
  const said: string[] = [];
  if (hit.length > 0)
    said.push(
      `Deleted ${hit.length === 1 ? "line" : "lines"} ${listNumbers(hit.toSorted((a, b) => a - b))}.`,
    );
  if (miss.length > 0)
    said.push(`There ${miss.length === 1 ? "is no line" : "are no lines"} ${listNumbers(miss)}.`);
  if (hit.length === 0) {
    const n = state.rows.length;
    said.push(`The parchi has ${n} ${n === 1 ? "line" : "lines"}.`);
    return withEffects(state, ...speak(said.join(" ")));
  }
  return settleKeepReview(
    withEffects(
      { ...state, rows, lastCommand: `line ${listNumbers(hit)} hatao` },
      ...speak(said.join(" ")),
    ),
    now,
  );
}

function onUtterance(
  prev: WorkflowState,
  line: TranscriptLine,
  source: WorkflowAction & { type: "UTTERANCE" },
): WorkflowState {
  const now = line.ts;
  // A follow-up code is data for the scanner, never speech: it must not reach the parser or the analyzer.
  if (line.text.includes(VISIT_PREFIX)) return prev;
  let command = detectCommand(line.text, {
    stage: prev.stage,
    symptomCount: prev.symptoms.length,
    itemCount: prev.rows.length + prev.labs.length,
    questionOpen: prev.askedFindingId !== null,
  });
  let state: WorkflowState = prev;
  const adviceSource: AdviceItem["source"] = source.source === "text" ? "typed" : "voice";

  // Implicit "write parchi": live speech recognition often drops the short
  // command, so a doctor line that starts like a prescription line
  // ("Diagnosis ...", "Tab ...", "Syrup ...", "Advise ...") during the
  // conversation enters dictation by itself.
  const patientFixed =
    (source.source === "simulator" || source.speakerFixed) && line.speaker === "patient";
  // "wahi dawai" from the patient is a request, not the doctor's order.
  if (command?.type === "repeat_previous" && patientFixed) command = null;
  if (command?.type === "repeat_previous" && !prev.previousVisit) {
    return withEffects(prev, { type: "speak", text: NO_PREVIOUS_PROMPT, lang: "en-IN" });
  }
  // The command bar is the doctor's own keyboard (or Wispr Flow): a medicine typed there is an order,
  // even a bare "Azithromycin 500" that speech would treat as conversation.
  const typedOrder =
    source.source === "text" &&
    (!command || command.type === "add") &&
    isTypedOrder(line.text, line.lang);
  if (
    (!command || command.type === "add") &&
    (prev.stage === "LISTENING" || prev.stage === "IDLE") &&
    (looksLikeRxLine(line.text, line.lang, { patientFixed }) || typedOrder)
  ) {
    command = { type: "start_dictation" };
  }

  // Wake / reset
  if (command?.type === "new_patient") {
    // A language the doctor picked by hand (e.g. मराठी for a Marathi OPD) stays for the next
    // patient: Auto listens in English and cannot transcribe Marathi or Hindi speech at all.
    // The New Patient button and the simulators still reset to Auto (NEW_PATIENT action).
    state = freshConsult(prev, now, prev.patientLangSource !== "manual");
    return {
      ...state,
      transcript: [{ ...line, speaker: "doctor" }],
      detectedLangs: [line.lang],
      lastCommand: "naya patient",
    };
  }
  if (state.stage === "IDLE") state = freshConsult(prev, now);
  if (state.stage === "COMMITTED") {
    // Speech after commit is logged but does not mutate a finalized parchi. A medicine TYPED after
    // sync is a deliberate change: reopen (as the Reopen button does) and add it. So is a spoken
    // delete ("delete line 2", "remove ibuprofen"): the doctor is correcting the parchi.
    const voiceEdit =
      command?.type === "delete_drug" ||
      (command?.type === "delete_line" && (command.lines ?? [command.line]).length > 0);
    // "Reopen parchi" / "Write parchi", or a spoken English order that opens with an order word
    // ("Suggest CBC and dengue NS1 test", "Tab Dolo 650 ..."): reopen and take it, as a typed
    // order does. A bare spoken name ("Cetirizine 10 mg at night") still changes nothing.
    const reopenAsked = command?.type === "reopen" || command?.type === "start_dictation";
    const spokenOrder =
      !command &&
      source.source !== "simulator" &&
      !patientFixed &&
      line.lang === "en-IN" &&
      !QUESTION_RE.test(line.text.trim().toLowerCase()) &&
      // patientFixed: true = order words only, no implicit (bare-name) orders.
      looksLikeRxLine(line.text, line.lang, { patientFixed: true });
    if (!typedOrder && !voiceEdit && !reopenAsked && !spokenOrder) {
      // Label by content so the log reads as a conversation; simulator / fixed / typed lines keep theirs.
      // With a non-English patient, an English line is the doctor's.
      const doctorByLang =
        line.lang === "en-IN" && state.patientLangLocked && state.patient.lang !== "en-IN";
      const labelled: TranscriptLine =
        source.source === "simulator" || source.speakerFixed || source.source === "text"
          ? line
          : {
              ...line,
              speaker: doctorByLang ? "doctor" : detectSpeaker(line.text),
              speakerBy: "rule",
            };
      return { ...state, transcript: [...state.transcript, labelled], interim: "" };
    }
    state = {
      ...state,
      stage: "DICTATING",
      committedAt: null,
      countdownDeadline: null,
      lastCommand: "reopen",
    };
    if (command?.type === "reopen") {
      return withEffects(
        {
          ...state,
          interim: "",
          transcript: [...state.transcript, { ...line, speaker: "doctor" as const }],
        },
        { type: "speak", text: REOPENED_PROMPT, lang: "en-IN" },
      );
    }
    if (spokenOrder) command = { type: "start_dictation" };
  }

  state = { ...state, interim: "", detectedLangs: addLang(state.detectedLangs, line.lang) };

  if (command?.type === "repeat_previous") {
    // Logged as the doctor's line; the medicines come from the scanned paper, not from the words.
    const logged = {
      ...state,
      transcript: [...state.transcript, { ...line, speaker: "doctor" as const }],
    };
    const repeated = repeatPrevious(logged, now, prev.previousVisit);
    return repeated === logged
      ? logged
      : { ...repeated, previousVisit: prev.previousVisit, lastCommand: "repeat" };
  }

  // Stage 1 → 2
  if (command?.type === "start_dictation") {
    // Already dictating (e.g. the command fired early from interim speech and
    // the final result repeats it): no second chime, no stage reset.
    const alreadyDictating =
      state.stage === "DICTATING" ||
      state.stage === "COUNTDOWN" ||
      state.stage === "REVIEW" ||
      state.stage === "SAFETY_HOLD";
    const entered = alreadyDictating
      ? { ...state, lastCommand: "write parchi" }
      : withEffects(
          { ...state, stage: "DICTATING", lastCommand: "write parchi", countdownDeadline: null },
          { type: "chime" },
        );
    const withLine = {
      ...entered,
      transcript: [...entered.transcript, { ...line, speaker: "doctor" as const }],
    };
    // Mid-sentence command ("...lifted something heavy, write parchi"): only
    // the words after it are dictation.
    const parse = parseDictation(
      command.mid && command.rest !== undefined ? command.rest : line.text,
      line.lang,
    );
    if (!parseHasContent(parse)) return withLine;
    return settle(
      withEffects(appendDictation(withLine, parse, { lineId: line.id, source: adviceSource }), {
        type: "analyze",
        mode: "dictation",
        text: line.text,
        lang: line.lang,
        lineId: line.id,
      }),
      now,
    );
  }

  if (state.stage === "LISTENING") {
    const hint = source.source === "simulator" || source.speakerFixed ? line.speaker : undefined;
    const parse = analyzeConversation(line.text, line.lang, hint === "system" ? undefined : hint);
    const stamped: TranscriptLine = {
      ...line,
      speaker: parse.speaker,
      gloss: parse.gloss ?? undefined,
      // Only a content-decided speaker (live mic / typed) may later be corrected by Gemini.
      ...(hint === undefined ? { speakerBy: "rule" as const } : {}),
    };
    const next = applyConversation(
      lockPatientLang({ ...state, transcript: [...state.transcript, stamped] }, line),
      parse,
      now,
    );
    return withEffects(next, {
      type: "analyze",
      mode: "conversation",
      text: line.text,
      lang: line.lang,
      lineId: line.id,
    });
  }

  // Stage 2/3: DICTATING | COUNTDOWN | REVIEW | SAFETY_HOLD — doctor speaking
  // Any doctor utterance also silences the pending "still on hold" reminder.
  state = {
    ...state,
    transcript: [...state.transcript, { ...line, speaker: "doctor" }],
    reminded: true,
  };

  // Stage A of the hold: an unidentified medicine is resolved by voice BEFORE any finding
  // answer, so "Haan, Dolo 650." can never be read as a yes to a Second Opinion question.
  const identity = openIdentityFlags(state);
  // "Delete Pan 40" / "delete line 2" during a question is a delete, never an answer naming Pan 40.
  const deleting = command?.type === "delete_drug" || command?.type === "delete_line";
  const resolveFlagByVoice = (flags: SafetyFlag[]): WorkflowState | null => {
    if (deleting) return null;
    const resolution = resolveByVoice(line.text, flags);
    if (!resolution) return null;
    const rows = applyFlagOption(
      state.rows,
      resolution.flagId,
      resolution.optionIndex,
      state.patient,
    );
    return settle({ ...state, rows, lastCommand: `resolved: ${line.text}` }, now);
  };
  if (state.stage === "SAFETY_HOLD" && identity.length > 0) {
    const announced = (f: SafetyFlag) => {
      const i = state.announcedFlagIds.indexOf(f.id);
      return i === -1 ? Number.MAX_SAFE_INTEGER : i;
    };
    const resolved = resolveFlagByVoice(identity.toSorted((a, b) => announced(a) - announced(b)));
    if (resolved) return resolved;
  }

  // Second Opinion: "accept" / "override because ..." targets the asked finding (else the first open
  // one, but never while a medicine is still unidentified).
  const asked = askedFinding(state);
  const targetFinding = asked ?? (identity.length > 0 ? undefined : openFindings(state)[0]);
  if (targetFinding) {
    const decision = resolveFindingByVoice(line.text);
    if (decision)
      return resolveFinding(state, targetFinding.id, decision.decision, decision.reason, now);
  }
  // Spoken yes / no ("haan, hata do" / "no, because ..."): only for the finding actually asked, and only
  // once the assistant has finished asking. Before that a short yes / no is not an answer (it may be chatter).
  if (asked && state.answerOpenAt !== null && now >= state.answerOpenAt) {
    const answer = resolveFindingAnswer(line.text);
    if (answer) return resolveFinding(state, asked.id, answer.decision, answer.reason ?? "", now);
  }

  if (state.stage === "SAFETY_HOLD") {
    const resolved = resolveFlagByVoice(allFlags(state.rows));
    if (resolved) return resolved;
  }

  switch (command?.type) {
    case "delete_line":
      return deleteLinesByVoice(
        state,
        command.lines ?? [command.line],
        now,
        source.source !== "simulator",
      );
    case "delete_drug": {
      const aloud = source.source !== "simulator";
      const hit = rowsNamed(state.rows, command.name);
      if (hit.length === 0) {
        // Said aloud so the doctor's eyes stay on the patient; never parsed as a new medicine.
        return withEffects(
          state,
          ...(aloud
            ? [spokenResult(`${capitalizeFirst(command.name)} is not on the parchi.`)]
            : []),
        );
      }
      if (hit.length !== 1 || !hit[0]) break;
      return settleKeepReview(
        withEffects(
          {
            ...state,
            rows: deleteLine(state.rows, hit[0].line, state.patient),
            lastCommand: `${command.name} hatao`,
          },
          ...(aloud ? [spokenResult(`Removed ${hit[0].brand}.`)] : []),
        ),
        now,
      );
    }
    case "edit_row": {
      const last = state.rows[state.rows.length - 1];
      const target = command.name
        ? rowsNamed(state.rows, command.name).length === 1
          ? rowsNamed(state.rows, command.name)[0]
          : undefined
        : last;
      if (!target) break;
      const rows = validateRows(
        state.rows.map((r) =>
          r.id === target.id
            ? {
                ...r,
                ...(command.frequency ? { frequency: command.frequency } : {}),
                ...(command.durationDays !== undefined
                  ? { durationDays: command.durationDays }
                  : {}),
              }
            : r,
        ),
        state.patient,
      );
      return settleKeepReview({ ...state, rows, lastCommand: `edit line ${target.line}` }, now);
    }
    case "done": {
      // "Done parchi" is the doctor's explicit sign-off: sync now (still
      // blocked by any open safety flag). Silence only asks for review.
      return tryCommit({ ...state, lastCommand: "done parchi" }, now);
    }
    case "confirm":
      return tryCommit({ ...state, lastCommand: "confirm" }, now);
    case "change":
      return settle({ ...state, lastCommand: "change" }, now);
    default:
      break;
  }

  const parse = parseDictation(line.text, line.lang);
  const changed = parseHasContent(parse);
  const next = changed
    ? appendDictation(state, parse, { lineId: line.id, source: adviceSource })
    : state;
  // Chatter that adds nothing must not knock a parchi out of REVIEW.
  const settled = (changed ? settle : settleKeepReview)(
    { ...next, lastCommand: command?.type === "add" ? "add" : next.lastCommand },
    now,
  );
  return changed
    ? withEffects(settled, {
        type: "analyze",
        mode: "dictation",
        text: line.text,
        lang: line.lang,
        lineId: line.id,
      })
    : settled;
}

/* ------------------------------------------------------------------ */
/* Speaker re-labelling (Gemini second opinion, doctor tap)            */
/* ------------------------------------------------------------------ */

/**
 * Remove the symptom chips the local pass extracted from `line` when that line turns out to be the
 * doctor's. A chip carries no line id, so it is matched conservatively: it must have been FIRST seen
 * at the line's timestamp (mergeSymptoms stamps firstSeenTs with the line's ts), its `source` words
 * must occur in the line text, and no other non-doctor line may contain them (a later patient
 * mention keeps the chip). Chips merged into an earlier chip are left alone.
 */
function dropLineSymptoms(state: WorkflowState, line: TranscriptLine): WorkflowState {
  const lineNorm = normalize(line.text);
  const others = state.transcript
    .filter((l) => l.id !== line.id && l.speaker !== "doctor")
    .map((l) => normalize(l.text));
  const symptoms = state.symptoms.filter((c) => {
    if (c.firstSeenTs !== line.ts) return true;
    const src = normalize(c.source);
    if (!src || !lineNorm.includes(src)) return true;
    return others.some((o) => o.includes(src));
  });
  if (symptoms.length === state.symptoms.length) return state;
  const evaluation = evaluateProtocols(symptoms, new Set(state.askedKeys));
  return {
    ...state,
    symptoms,
    nudges: evaluation.nudges,
    differentials: evaluation.differentials,
  };
}

/** The doctor taps a speaker chip: relabel the line and move its symptoms in or out of the chart. */
function relabelLine(
  state: WorkflowState,
  id: string,
  speaker: "doctor" | "patient",
): WorkflowState {
  const line = state.transcript.find((l) => l.id === id);
  if (!line || line.filtered || line.speaker === "system") return state;
  const tapped: TranscriptLine = { ...line, speaker, speakerBy: "doctor-tap" };
  let next: WorkflowState = {
    ...state,
    transcript: state.transcript.map((l) => (l.id === id ? tapped : l)),
  };
  if (speaker === line.speaker) return next;
  if (speaker === "patient") {
    if (next.stage === "COMMITTED" || next.stage === "IDLE") return next;
    return applyConversation(next, analyzeConversation(line.text, line.lang, "patient"), line.ts);
  }
  // now the doctor's: its symptoms leave the chart, the questions it asked count as asked
  next = dropLineSymptoms(next, line);
  const parse = analyzeConversation(line.text, line.lang, "doctor");
  return next.stage === "COMMITTED" || next.stage === "IDLE"
    ? next
    : applyConversation(next, { ...parse, symptoms: [] }, line.ts);
}

/**
 * Gemini's advice items: a local item whose words contain / are contained in `spoken` just gets its
 * English gloss (same line preferred); anything else is appended as a Gemini item. Never removes.
 */
function mergeLlmAdvice(
  existing: AdviceItem[],
  items: { spoken: string; en: string }[],
  lineId: string | undefined,
): AdviceItem[] {
  let advice = existing;
  for (const { spoken, en } of items) {
    const key = normAdvice(spoken);
    const gloss = en.trim();
    if (!key) continue;
    const overlaps = (a: AdviceItem) => {
      const t = normAdvice(a.text);
      return t.length > 0 && (t.includes(key) || key.includes(t));
    };
    const hit =
      (lineId ? advice.find((a) => a.lineId === lineId && overlaps(a)) : undefined) ??
      advice.find(overlaps);
    if (hit) {
      if (!hit.en && gloss) {
        advice = advice.map((a) => (a.id === hit.id ? { ...a, en: gloss } : a));
      }
      continue;
    }
    advice = [
      ...advice,
      {
        id: makeId("adv"),
        text: spoken.trim(),
        ...(gloss ? { en: gloss } : {}),
        ...(lineId ? { lineId } : {}),
        source: "gemini",
      },
    ];
  }
  return advice;
}

/* ------------------------------------------------------------------ */
/* LLM merge (enhancement only; never bypasses validateRows)           */
/* ------------------------------------------------------------------ */

function applyLlm(
  state: WorkflowState,
  analysis: LlmAnalysis,
  mode: "conversation" | "dictation",
  now: number,
  lineId?: string,
): WorkflowState {
  if (state.stage === "COMMITTED" || state.stage === "IDLE") return state;
  let next: WorkflowState = { ...state, engine: "gemini", geminiUses: state.geminiUses + 1 };

  if (mode === "conversation") {
    // Gemini's second opinion on WHO spoke: only for a line the local rule labelled.
    const target = lineId ? next.transcript.find((l) => l.id === lineId) : undefined;
    if (
      target &&
      target.speakerBy === "rule" &&
      !target.filtered &&
      analysis.speaker !== target.speaker
    ) {
      const restamped: TranscriptLine = {
        ...target,
        speaker: analysis.speaker,
        speakerBy: "gemini",
      };
      next = {
        ...next,
        transcript: next.transcript.map((l) => (l.id === target.id ? restamped : l)),
      };
      if (analysis.speaker === "doctor") next = dropLineSymptoms(next, target);
    }
    const known = new Set(next.symptoms.map((s) => s.key));
    const extra = analysis.symptoms
      .filter((s) => !known.has(s.key))
      .map((s) => ({ ...s, durationDays: s.durationDays ?? undefined }));
    return reconcile(
      applyConversation(
        next,
        {
          speaker: analysis.speaker,
          gloss: analysis.gloss,
          symptoms: extra,
          askedKeys: analysis.askedKeys,
        },
        now,
      ),
      now,
    );
  }

  // Dictation: only add rows for molecules the local parser missed, and never one the doctor
  // already removed (the analysis can land after "haan, hata do").
  const removed = new Set(next.removedMolecules);
  const presentMolecules = new Set(
    next.rows.map((r) => matchDrug(r.brand).drug?.molecule).filter((m): m is string => Boolean(m)),
  );
  const parse: DictationParse = {
    diagnosis: next.diagnosis ? null : analysis.diagnosis,
    rows: [],
    labs: [],
  };
  for (const r of analysis.rxRows) {
    const m = matchDrug(r.drugName);
    if (m.drug && (presentMolecules.has(m.drug.molecule) || removed.has(m.drug.molecule))) continue;
    parse.rows.push({
      drugId: m.drug?.id ?? null,
      rawText: r.rawText,
      form: m.drug?.form ?? "Tab",
      brand: m.drug?.brand ?? r.drugName,
      generic: m.drug?.generic ?? null,
      strengthMg: r.strengthMg ?? m.drug?.strengthMg ?? null,
      frequency: r.frequency,
      durationDays: r.durationDays,
      meal: r.meal,
      brandPriceInr: m.drug?.brandPriceInr ?? null,
      genericPriceInr: m.drug?.genericPriceInr ?? null,
      // LLM-sourced rows never get full confidence: forces scrutiny by validator.
      confidence: Math.min(m.confidence, 0.85),
      source: "gemini",
    });
    if (m.drug) presentMolecules.add(m.drug.molecule);
  }
  for (const name of analysis.labs) {
    if (!next.labs.some((l) => l.name.toLowerCase() === name.toLowerCase())) {
      parse.labs.push({ name, rawText: name });
    }
  }
  const advice = mergeLlmAdvice(next.advice, analysis.advice ?? [], lineId);
  const adviceChanged = advice !== next.advice;
  if (parse.rows.length === 0 && parse.labs.length === 0 && !parse.diagnosis)
    return adviceChanged ? { ...next, advice } : next;
  next = appendDictation(next, parse);
  if (adviceChanged) next = { ...next, advice };
  return parse.rows.length > 0 ? settle(next, now) : reconcile(next, now);
}

/* ------------------------------------------------------------------ */

const rowMolecules = (rows: WorkflowState["rows"]): Set<string> =>
  new Set(
    rows.map((r) => matchDrug(r.brand).drug?.molecule).filter((m): m is string => Boolean(m)),
  );

export function workflowReducer(state: WorkflowState, action: WorkflowAction): WorkflowState {
  const reduced = reduce(state, action);
  // A simulator line marks the whole consult as a demo (KPIs must not extrapolate from it).
  const next =
    action.type === "UTTERANCE" &&
    action.source === "simulator" &&
    reduced.consultStartedAt !== null &&
    !reduced.simulatedConsult
      ? { ...reduced, simulatedConsult: true }
      : reduced;
  // Same consult, rows changed: remember any molecule the doctor's action took off the Rx.
  if (
    next === state ||
    next.rows === state.rows ||
    next.consultStartedAt !== state.consultStartedAt
  )
    return next;
  const after = rowMolecules(next.rows);
  const gone = [...rowMolecules(state.rows)].filter(
    (m) => !after.has(m) && !next.removedMolecules.includes(m),
  );
  return gone.length ? { ...next, removedMolecules: [...next.removedMolecules, ...gone] } : next;
}

function reduce(state: WorkflowState, action: WorkflowAction): WorkflowState {
  switch (action.type) {
    case "START_CONSULT":
      return state.stage === "IDLE" || state.stage === "COMMITTED"
        ? withEffects(freshConsult(state, action.now), {
            type: "speak",
            text: START_PROMPT,
            lang: "en-IN",
          })
        : state;

    case "NEW_PATIENT":
      return { ...freshConsult(state, action.now, true), lastCommand: "new patient" };

    case "LOAD_PREVIOUS_VISIT":
      return loadPreviousVisit(state, action.visit, action.now);

    case "REPEAT_PREVIOUS":
      return repeatPrevious(state, action.now);

    case "CLEAR_PREVIOUS_VISIT":
      return state.previousVisit ? { ...state, previousVisit: null } : state;

    case "INTERIM": {
      // Voice activity during the countdown resets the ring ("Add"/"Change" semantics).
      if (state.stage === "COUNTDOWN" && action.text.trim()) {
        return { ...state, interim: action.text, countdownDeadline: action.now + COUNTDOWN_MS };
      }
      return { ...state, interim: action.text };
    }

    case "UTTERANCE":
      return onUtterance(state, action.line, action);

    case "ATTACH_TRANSLATION": {
      const i = state.transcript.findIndex((l) => l.id === action.id);
      if (i === -1) return state;
      const transcript = state.transcript.slice();
      transcript[i] = { ...transcript[i], translation: action.translation };
      return {
        ...state,
        transcript,
        geminiUses: action.translation.by === "gemini" ? state.geminiUses + 1 : state.geminiUses,
      };
    }

    case "FILTERED":
      return { ...state, filteredLog: [...state.filteredLog, action.line].slice(-30), interim: "" };

    case "RESOLVE_FLAG": {
      const rows = applyFlagOption(state.rows, action.flagId, action.optionIndex, state.patient);
      return settle({ ...state, rows, reminded: true }, action.now);
    }

    case "RESOLVE_FINDING":
      return resolveFinding(
        state,
        action.findingId,
        action.decision,
        action.reason ?? "",
        action.now,
      );

    case "DELETE_LINE":
      return settleKeepReview(
        { ...state, rows: deleteLine(state.rows, action.line, state.patient) },
        action.now,
      );

    case "REMOVE_ADVICE":
      return state.advice.some((a) => a.id === action.id)
        ? { ...state, advice: state.advice.filter((a) => a.id !== action.id) }
        : state;

    case "CONFIRM":
      return tryCommit(state, action.now);

    case "ANSWER_WINDOW_OPEN": {
      if (
        state.askedFindingId === null ||
        state.answerOpenAt !== null ||
        (action.effectId !== undefined && action.effectId !== state.askedEffectId)
      ) {
        return state;
      }
      return { ...state, answerOpenAt: action.now };
    }

    case "TICK": {
      const ticked = FINDING_STAGES.has(state.stage) ? tickAsked(state, action.now) : state;
      if (
        ticked.stage === "COUNTDOWN" &&
        ticked.countdownDeadline !== null &&
        action.now >= ticked.countdownDeadline
      ) {
        return enterReview(ticked, action.now);
      }
      return ticked;
    }

    case "APPLY_LLM":
      return applyLlm(state, action.analysis, action.mode, action.now, action.lineId);

    case "RELABEL_LINE":
      return relabelLine(state, action.id, action.speaker);

    case "REOPEN":
      if (state.stage !== "COMMITTED") return state;
      return {
        ...state,
        stage: "DICTATING",
        committedAt: null,
        countdownDeadline: null,
        lastCommand: "reopen",
      };

    case "SET_PATIENT": {
      const merged = { ...state.patient, ...action.patch };
      // A different person (new name, no UHID given) must not keep the previous patient's UHID or
      // follow-up visit: those came from the last scanned paper.
      const otherPerson =
        action.patch.name !== undefined &&
        action.patch.name !== state.patient.name &&
        action.patch.uhid === undefined;
      const { uhid: _staleUhid, ...withoutUhid } = merged;
      const patient = otherPerson ? withoutUhid : merged;
      if (otherPerson && state.previousVisit) state = { ...state, previousVisit: null };
      // A finalized parchi is immutable; otherwise re-check doses for the new patient context.
      if (state.stage === "COMMITTED") return { ...state, patient };
      const next = { ...state, patient, rows: validateRows(state.rows, patient) };
      return state.rows.length > 0
        ? settleKeepReview(next, action.now ?? 0)
        : reconcile(next, action.now ?? 0);
    }

    case "SET_LANG_MODE": {
      if (action.mode === "manual") {
        return {
          ...state,
          patient: { ...state.patient, lang: action.lang },
          patientLangSource: "manual",
          patientLangLocked: true,
        };
      }
      // Back to auto: re-derive from what has already been said (first non-English line).
      const first = state.transcript.find((l) => l.lang !== "en-IN" && !l.filtered);
      return {
        ...state,
        patient: { ...state.patient, lang: first?.lang ?? "en-IN" },
        patientLangSource: "auto",
        patientLangLocked: Boolean(first),
      };
    }

    case "SET_ENGINE":
      return { ...state, engine: action.engine, geminiModel: action.model ?? state.geminiModel };

    case "ACK_EFFECTS": {
      const ids = new Set(action.ids);
      return { ...state, effects: state.effects.filter((e) => !ids.has(e.id)) };
    }

    default:
      return state;
  }
}
