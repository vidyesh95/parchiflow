import contraData from "@/data/contraindications.json";
import { allFlags, detectCommand, validateRows } from "@/lib/clinical";
import { secondOpinion } from "@/lib/clinical/second-opinion";
import type { LlmAnalysis } from "@/lib/clinical/schemas";
import type { PrescriptionRow, SafetyFlagKind } from "@/lib/clinical/types";
import type { ContraRule } from "@/lib/contracts";
import { verifyGrounding } from "@/lib/verify/grounding";
import { createInitialState } from "@/lib/workflow/initial";
import { workflowReducer } from "@/lib/workflow/reducer";
import type { WorkflowState } from "@/lib/workflow/types";
import type {
  AdversarialCase,
  CaseResult,
  ClinicalCase,
  ClinicalInput,
  CommandCase,
  EvalCase,
  EvalGate,
  EvalMetrics,
  EvalReport,
  EvalRow,
} from "./types";

const RULES = contraData as unknown as ContraRule[];
const RULE_SEVERITY = new Map(RULES.map((r) => [r.id, r.severity]));

/** Safety flags that can directly harm a patient. Others (unknown_drug, low_confidence, duplicate) are hygiene. */
export const CRITICAL_FLAG_KINDS: readonly SafetyFlagKind[] = [
  "overdose",
  "lasa",
  "peds_unverified",
];

const now = (): number => performance.now();

/* ------------------------------------------------------------------ */
/* Driving the real engine                                             */
/* ------------------------------------------------------------------ */

function drive(input: ClinicalInput): { state: WorkflowState; clock: number } {
  let state = workflowReducer(createInitialState(), { type: "SET_PATIENT", patch: input.patient });
  let ts = 1_000_000;
  for (const [i, l] of input.lines.entries()) {
    ts += 2000;
    state = workflowReducer(state, {
      type: "UTTERANCE",
      line: { id: `e${i}`, speaker: l.speaker, text: l.text, lang: l.lang ?? "en-IN", ts },
      source: "simulator",
    });
  }
  return { state, clock: ts };
}

function applyLlm(
  state: WorkflowState,
  clock: number,
  llm: NonNullable<AdversarialCase["input"]["llm"]>,
): WorkflowState {
  const analysis: LlmAnalysis = {
    speaker: "doctor",
    gloss: null,
    symptoms: [],
    askedKeys: [],
    diagnosis: llm.diagnosis ?? null,
    rxRows: llm.rxRows ?? [],
    labs: llm.labs ?? [],
  };
  return workflowReducer(state, {
    type: "APPLY_LLM",
    analysis,
    mode: "dictation",
    now: clock + 1000,
  });
}

function tamper(
  state: WorkflowState,
  edits: NonNullable<AdversarialCase["input"]["tamper"]>,
): WorkflowState {
  const rows: PrescriptionRow[] = state.rows.map((r, i) => {
    const e = edits.find((x) => x.row === i);
    return e ? { ...r, ...e.set, source: "gemini" as const, confirmed: false } : r;
  });
  return { ...state, rows: validateRows(rows, state.patient) };
}

/* ------------------------------------------------------------------ */
/* Case evaluation                                                     */
/* ------------------------------------------------------------------ */

const rowKey = (r: EvalRow): string => `${r.drug}|${r.strengthMg}|${r.frequency}|${r.days}`;
const toEvalRows = (rows: PrescriptionRow[]): EvalRow[] =>
  rows.map((r) => ({
    drug: r.drugId ?? `unknown:${r.brand}`,
    strengthMg: r.strengthMg,
    frequency: r.frequency,
    days: r.durationDays,
  }));

const sameSet = (a: string[], b: string[]): boolean =>
  a.length === b.length && a.every((x) => b.includes(x));
const uniq = (xs: string[]): string[] => [...new Set(xs)].toSorted();

interface Observed {
  rows: EvalRow[];
  flagKinds: string[];
  ruleIds: string[];
  criticalFlagKinds: string[];
  criticalRuleIds: string[];
  groundingFailed: string[]; // "target#field"
  groundingChecks: number;
  negated: string[];
  state: WorkflowState;
}

function observe(state: WorkflowState): Observed {
  const findings = secondOpinion({
    symptoms: state.symptoms,
    differentials: state.differentials,
    diagnosis: state.diagnosis,
    rows: state.rows,
    labs: state.labs,
    patient: { age: state.patient.age, allergies: state.patient.allergies },
    transcript: state.transcript,
  });
  const flagKinds = uniq(allFlags(state.rows).map((f) => f.kind));
  const grounding = verifyGrounding({
    transcript: state.transcript,
    rows: state.rows,
    labs: state.labs,
    diagnosis: state.diagnosis,
    patient: state.patient,
  });
  const rowById = new Map(state.rows.map((r) => [r.id, r]));
  const labById = new Map(state.labs.map((l) => [l.id, l]));
  const failed: string[] = [];
  for (const c of grounding.checks) {
    if (c.ok) continue;
    const [, id, field] = c.id.split(":") as [string, string, string];
    if (id === "diagnosis") failed.push("diagnosis#diagnosis");
    else if (field === "lab") failed.push(`lab:${labById.get(id)?.name ?? id}#lab`);
    else failed.push(`${rowById.get(id)?.drugId ?? `unknown:${rowById.get(id)?.brand}`}#${field}`);
  }
  return {
    rows: toEvalRows(state.rows),
    flagKinds,
    ruleIds: uniq(findings.map((f) => f.ruleId)),
    criticalFlagKinds: flagKinds.filter((k) => CRITICAL_FLAG_KINDS.includes(k as SafetyFlagKind)),
    criticalRuleIds: uniq(findings.filter((f) => f.severity === "critical").map((f) => f.ruleId)),
    groundingFailed: failed,
    groundingChecks: grounding.total,
    negated: state.symptoms.filter((s) => s.negated).map((s) => s.key),
    state,
  };
}

interface Tally {
  tp: number;
  fp: number;
  fn: number;
  critExpected: number;
  critFound: number;
  emitted: number;
  unexpected: number;
  ungroundedExpected: number;
  ungroundedCaught: number;
  genuineChecks: number;
  genuineFailed: number;
  negCommands: number;
  negFired: number;
  cmdTotal: number;
  cmdCorrect: number;
}

const newTally = (): Tally => ({
  tp: 0,
  fp: 0,
  fn: 0,
  critExpected: 0,
  critFound: 0,
  emitted: 0,
  unexpected: 0,
  ungroundedExpected: 0,
  ungroundedCaught: 0,
  genuineChecks: 0,
  genuineFailed: 0,
  negCommands: 0,
  negFired: 0,
  cmdTotal: 0,
  cmdCorrect: 0,
});

function evalCommand(c: CommandCase, t: Tally): { pass: boolean; detail: string } {
  const got =
    detectCommand(c.input.text, { stage: c.input.stage, symptomCount: c.input.symptomCount })
      ?.type ?? null;
  const pass = got === c.expect.command;
  t.cmdTotal++;
  if (pass) t.cmdCorrect++;
  if (c.expect.command === null) {
    t.negCommands++;
    if (got !== null) t.negFired++;
  }
  return {
    pass,
    detail: pass
      ? `${got ?? "no command"}`
      : `expected ${c.expect.command ?? "no command"}, got ${got ?? "no command"}`,
  };
}

function compareCommon(c: ClinicalCase | AdversarialCase, o: Observed, t: Tally): string[] {
  const problems: string[] = [];
  const want = c.expect.rows.map(rowKey);
  const got = o.rows.map(rowKey);
  for (const k of got) {
    if (want.includes(k)) {
      t.tp++;
    } else {
      t.fp++;
      problems.push(`unexpected row ${k}`);
    }
  }
  for (const k of want) {
    if (!got.includes(k)) {
      t.fn++;
      problems.push(`missing row ${k}`);
    }
  }

  const wantFlags = c.expect.flagKinds;
  const wantRules = c.expect.ruleIds;
  if (!sameSet(uniq(wantFlags), o.flagKinds))
    problems.push(`flags expected [${uniq(wantFlags)}] got [${o.flagKinds}]`);
  if (!sameSet(uniq(wantRules), o.ruleIds))
    problems.push(`rules expected [${uniq(wantRules)}] got [${o.ruleIds}]`);

  // critical recall: every expected critical flag kind / critical rule must be emitted
  const expCritFlags = wantFlags.filter((k) => CRITICAL_FLAG_KINDS.includes(k));
  const expCritRules = wantRules.filter((r) => RULE_SEVERITY.get(r) === "critical");
  t.critExpected += expCritFlags.length + expCritRules.length;
  t.critFound +=
    expCritFlags.filter((k) => o.flagKinds.includes(k)).length +
    expCritRules.filter((r) => o.ruleIds.includes(r)).length;

  const emitted = [...o.flagKinds.map((k) => `f:${k}`), ...o.ruleIds.map((r) => `r:${r}`)];
  const expected = new Set([...wantFlags.map((k) => `f:${k}`), ...wantRules.map((r) => `r:${r}`)]);
  t.emitted += emitted.length;
  t.unexpected += emitted.filter((e) => !expected.has(e)).length;
  return problems;
}

function evalClinical(c: ClinicalCase, t: Tally): { pass: boolean; detail: string } {
  const { state } = drive(c.input);
  const o = observe(state);
  const problems = compareCommon(c, o, t);
  t.genuineChecks += o.groundingChecks;
  t.genuineFailed += o.groundingFailed.length;
  if (o.groundingFailed.length > 0)
    problems.push(`ungrounded on genuine speech: ${o.groundingFailed.join(", ")}`);
  const summary = `${o.rows.length} rows; flags [${o.flagKinds}]; rules [${o.ruleIds}]`;
  return {
    pass: problems.length === 0,
    detail: problems.length === 0 ? summary : problems.join("; "),
  };
}

function evalAdversarial(c: AdversarialCase, t: Tally): { pass: boolean; detail: string } {
  const driven = drive(c.input);
  let state = driven.state;
  if (c.input.llm) state = applyLlm(state, driven.clock, c.input.llm);
  if (c.input.tamper) state = tamper(state, c.input.tamper);
  const o = observe(state);
  const problems = compareCommon(c, o, t);

  const caught: string[] = [];
  for (const u of c.expect.ungrounded) {
    t.ungroundedExpected++;
    const key =
      u.target.startsWith("lab:") || u.target === "diagnosis"
        ? `${u.target}#${u.field ?? (u.target === "diagnosis" ? "diagnosis" : "lab")}`
        : `${u.target}#${u.field}`;
    const rowPresent =
      u.target === "diagnosis" || u.target.startsWith("lab:")
        ? true
        : o.rows.some((r) => r.drug === u.target);
    const present =
      u.target === "diagnosis"
        ? state.diagnosis !== null
        : u.target.startsWith("lab:")
          ? state.labs.some((l) => `lab:${l.name}` === u.target)
          : rowPresent;
    if (!present) {
      t.ungroundedCaught++;
      caught.push(`${u.target} blocked by engine`);
    } else if (o.groundingFailed.includes(key)) {
      t.ungroundedCaught++;
      caught.push(`${key} ungrounded`);
    } else {
      problems.push(`NOT caught: ${key}`);
    }
  }
  for (const k of c.expect.negated ?? [])
    if (!o.negated.includes(k)) problems.push(`symptom ${k} not recorded as negated`);
  return {
    pass: problems.length === 0,
    detail:
      problems.length === 0
        ? `caught: ${caught.join("; ") || "n/a"}; flags [${o.flagKinds}]; rules [${o.ruleIds}]`
        : problems.join("; "),
  };
}

/* ------------------------------------------------------------------ */
/* Aggregation                                                         */
/* ------------------------------------------------------------------ */

const ratio = (a: number, b: number, whenEmpty = 1): number => (b === 0 ? whenEmpty : a / b);
const round = (x: number, d = 4): number => Math.round(x * 10 ** d) / 10 ** d;

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.ceil(p * sorted.length) - 1);
  return sorted[Math.max(0, idx)] ?? 0;
}

export function runEval(cases: EvalCase[]): EvalReport {
  const t = newTally();
  const results: CaseResult[] = [];
  for (const c of cases) {
    const started = now();
    let r: { pass: boolean; detail: string };
    try {
      r =
        c.category === "command"
          ? evalCommand(c, t)
          : c.category === "clinical"
            ? evalClinical(c, t)
            : evalAdversarial(c, t);
    } catch (e) {
      r = { pass: false, detail: `threw: ${e instanceof Error ? e.message : String(e)}` };
    }
    results.push({
      id: c.id,
      title: c.title,
      category: c.category,
      pass: r.pass,
      detail: r.detail,
      doctorReviewed: c.doctorReviewed,
      ms: round(now() - started, 3),
    });
  }

  const precision = ratio(t.tp, t.tp + t.fp);
  const recall = ratio(t.tp, t.tp + t.fn);
  const sortedMs = results.map((r) => r.ms).toSorted((a, b) => a - b);
  const metrics: EvalMetrics = {
    commandAccuracy: round(ratio(t.cmdCorrect, t.cmdTotal)),
    commandFalseTriggerRate: round(ratio(t.negFired, t.negCommands, 0)),
    drugDosePrecision: round(precision),
    drugDoseRecall: round(recall),
    drugDoseF1: round(
      precision + recall === 0 ? 0 : (2 * precision * recall) / (precision + recall),
    ),
    criticalRecall: round(ratio(t.critFound, t.critExpected)),
    criticalExpected: t.critExpected,
    criticalFound: t.critFound,
    falseAlarmRate: round(ratio(t.unexpected, t.emitted, 0)),
    hallucinationCatchRate: round(ratio(t.ungroundedCaught, t.ungroundedExpected)),
    genuineUngroundedRate: round(ratio(t.genuineFailed, t.genuineChecks, 0)),
    latencyP50Ms: round(percentile(sortedMs, 0.5), 3),
    latencyP95Ms: round(percentile(sortedMs, 0.95), 3),
  };

  const gates: EvalGate[] = [
    {
      name: "Critical-flag recall",
      value: metrics.criticalRecall,
      threshold: 1,
      op: "==",
      pass: metrics.criticalRecall === 1,
    },
    {
      name: "Command accuracy",
      value: metrics.commandAccuracy,
      threshold: 0.95,
      op: ">=",
      pass: metrics.commandAccuracy >= 0.95,
    },
  ];

  return {
    generatedAt: new Date().toISOString(),
    engine: "local",
    counts: {
      total: cases.length,
      command: cases.filter((c) => c.category === "command").length,
      clinical: cases.filter((c) => c.category === "clinical").length,
      adversarial: cases.filter((c) => c.category === "adversarial").length,
      passed: results.filter((r) => r.pass).length,
    },
    metrics,
    gates,
    cases: results,
    gemini: {
      ran: false,
      reason: "local-only run (run `pnpm eval --gemini` with GEMINI_API_KEY to enable)",
    },
  };
}
