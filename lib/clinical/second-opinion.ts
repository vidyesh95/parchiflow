import contraData from "@/data/contraindications.json";
import protocolData from "@/data/protocols.json";
import type { ContraRule, FindingSeverity, SecondOpinionFinding } from "@/lib/contracts";
import type { FrequencyCode, MealTiming } from "./types";
import { getDrugById, matchDrug } from "./drug-matcher";
import { normalizeForCommand } from "./normalize";
import type {
  Differential,
  DrugRecord,
  LabTest,
  PatientInfo,
  PrescriptionRow,
  ProtocolRule,
  SymptomChip,
  TranscriptLine,
} from "./types";

/**
 * Second Opinion: deterministic clinical decision-support net. It never blocks
 * the doctor; every finding is a suggestion with reasoning and a citation. Pure:
 * same input -> same findings, in the same order, with the same ids.
 */

const RULES = contraData as unknown as ContraRule[];
const PROTOCOLS = protocolData as unknown as ProtocolRule[];

export function getContraRule(ruleId: string): ContraRule | undefined {
  return RULES.find((r) => r.id === ruleId);
}

/** Consult-level findings (missing test / missing drug) have no anchor row. */
export function isConsultFinding(f: Pick<SecondOpinionFinding, "id">): boolean {
  return f.id.endsWith(":consult");
}

/** The row a row-anchored finding points at (for drug-drug: the later row). */
export function findingAnchorRowId(f: Pick<SecondOpinionFinding, "id" | "ruleId">): string | null {
  return isConsultFinding(f) ? null : f.id.slice(f.ruleId.length + 1);
}

export interface FindingPromptContext {
  /** Patient age in years (for the paediatric rules). */
  age?: number | null;
  /** Days of fever so far (missing-test rule). */
  days?: number | null;
  /** Lab names the suggestion would order (missing-test rule). */
  labs?: string[];
  /** Molecules currently on the Rx (decides "already covers" vs "swap"). */
  rxMolecules?: string[];
  /** What is active in the consult (decides alternatives with `whenConditions`). */
  scope?: AlternativeScope;
}

/** The consult facts a conditional alternative is matched against. */
export interface AlternativeScope {
  symptoms: Pick<SymptomChip, "key" | "negated">[];
  differentials: Pick<Differential, "id">[];
  diagnosis: string | null;
}

export interface ResolvedAlternative {
  drug: DrugRecord;
  frequency: FrequencyCode;
  meal?: MealTiming;
  covers?: string;
  durationDays?: number;
}

const normWords = (s: string): string => s.toLowerCase().replace(/[_-]+/g, " ");

function anyConditionActive(conditions: string[], scope: AlternativeScope | undefined): boolean {
  if (!scope) return false;
  const dx = scope.diagnosis ? normWords(scope.diagnosis) : "";
  return conditions.some(
    (c) =>
      scope.symptoms.some((s) => !s.negated && s.key === c) ||
      scope.differentials.some((d) => d.id === c) ||
      (dx !== "" && dx.includes(normWords(c))),
  );
}

/** The rule's safer drug when it applies to this patient (age unknown counts as applying). */
export function applicableAlternative(
  rule: ContraRule | undefined,
  age: number | null | undefined,
  scope?: AlternativeScope,
): ResolvedAlternative | null {
  const alt = rule?.alternative;
  if (!alt) return null;
  if (typeof age === "number" && alt.minAgeYears !== undefined && age < alt.minAgeYears)
    return null;
  if (alt.whenConditions && !anyConditionActive(alt.whenConditions, scope)) return null;
  const drug = getDrugById(alt.drugId);
  if (!drug) return null;
  return {
    drug,
    frequency: alt.frequency,
    ...(alt.meal ? { meal: alt.meal } : {}),
    ...(alt.covers ? { covers: alt.covers } : {}),
    ...(alt.durationDays ? { durationDays: alt.durationDays } : {}),
  };
}

/** Molecule + strength as spoken: "Paracetamol 650"; with a fixed course "Zinc 20 mg". */
function alternativeName(alt: ResolvedAlternative): string {
  const name = capitalise(alt.drug.molecule);
  if (!alt.drug.strengthMg) return name;
  return `${name} ${alt.drug.strengthMg}${alt.durationDays ? " mg" : ""}`;
}

/** The question label for a swap: "Paracetamol 650" or "Zinc 20 mg for 14 days". */
export function alternativeQuestionLabel(alt: ResolvedAlternative): string {
  return `${alternativeName(alt)}${alt.durationDays ? ` for ${alt.durationDays} days` : ""}`;
}

/** The ack after a swap: "Paracetamol 650, three times a day" / "Zinc 20 mg, once a day for 14 days". */
export function alternativeAck(alt: ResolvedAlternative, frequencyWords: string): string {
  return `${alternativeName(alt)}, ${frequencyWords}${alt.durationDays ? ` for ${alt.durationDays} days` : ""}`;
}

const capitalise = (s: string): string => {
  const w = s.replace(/-/g, " ");
  return w.charAt(0).toUpperCase() + w.slice(1);
};

function joinNames(names: string[]): string {
  if (names.length <= 1) return names.join("");
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

/** "an 18-month-old" for a toddler, "a 3-year-old" otherwise; null when the age is unknown. */
function spokenAge(age: number | null | undefined): string | null {
  if (typeof age !== "number") return null;
  const [n, unit] = age < 2 ? [Math.round(age * 12), "month"] : [age, "year"];
  return `${/^(8|11|18)/.test(String(n)) ? "an" : "a"} ${n}-${unit}-old`;
}

/**
 * Spoken question for a finding. The assistant asks; the doctor answers by voice
 * ("haan, hata do" / "no, because ..."). Spoken strings must stay free of
 * command and answer words (accept / override / confirm / keep / delete / change /
 * done / write / parchi / yes / no / ok ...): the mic can hear them back.
 */
export function findingPrompt(
  f: Pick<SecondOpinionFinding, "ruleId" | "title">,
  drug: string,
  ctx: FindingPromptContext = {},
): string {
  const drop = "Shall I drop it from the prescription?";
  switch (f.ruleId) {
    case "dengue-nsaid":
    case "dengue-aspirin": {
      const why = `Doctor, ${drug} may worsen bleeding in suspected dengue.`;
      const alt = applicableAlternative(getContraRule(f.ruleId), ctx.age, ctx.scope);
      if (!alt) return `${why} ${drop}`;
      const name = capitalise(alt.drug.molecule);
      if (ctx.rxMolecules?.includes(alt.drug.molecule)) {
        return `${why} ${name} already covers ${alt.covers ?? "it"}. Shall I drop ${drug}?`;
      }
      return `${why} Shall I replace it with ${alternativeQuestionLabel(alt)}?`;
    }
    case "fq-child":
    case "aspirin-child": {
      const an = typeof ctx.age === "number" && /^(8|11|18)/.test(String(ctx.age));
      const who =
        typeof ctx.age === "number" ? `${an ? "an" : "a"} ${ctx.age}-year-old` : "a child";
      const base = `Doctor, ${drug} is not recommended for ${who}.`;
      const alt = applicableAlternative(getContraRule(f.ruleId), ctx.age, ctx.scope);
      if (alt && !ctx.rxMolecules?.includes(alt.drug.molecule)) {
        return `${base} Shall I replace it with ${alternativeQuestionLabel(alt)}?`;
      }
      return `${base} ${drop}`;
    }
    case "cpm-phenylephrine-under-4":
    case "cough-cold-under-2": {
      const name = drug.replace(/chlorpheniramine phenylephrine/i, (m) => m.replace(" ", " and "));
      const who = spokenAge(ctx.age);
      const base =
        f.ruleId === "cpm-phenylephrine-under-4"
          ? `Doctor, ${name} is not for children under four years${who ? `, and this patient is ${who}` : ""}.`
          : `Doctor, cough and cold medicine is not advised under two years${who ? `, and this patient is ${who}` : ""}.`;
      return `${base} Shall I drop ${name}?`;
    }
    case "fever-no-workup": {
      const days = typeof ctx.days === "number" ? `${ctx.days} days` : "several days";
      const labs = (ctx.labs ?? []).map((l) => l.replace(/\s*[(/].*$/, "").trim()).filter(Boolean);
      return `Doctor, fever for ${days} without tests. Shall I order ${labs.length ? joinNames(labs) : "the usual fever tests"}?`;
    }
    case "gastroenteritis-no-ors":
      return "Doctor, ORS is missing for the loose motions. Shall I put ORS on the prescription?";
    default:
      if (f.ruleId.startsWith("allergy-")) {
        return `Doctor, ${drug} conflicts with the recorded allergy. ${drop}`;
      }
      return "Doctor, I see a serious concern on the prescription. Shall I apply the suggestion?";
  }
}

export interface SecondOpinionInput {
  symptoms: SymptomChip[];
  differentials: Differential[];
  diagnosis: string | null;
  rows: PrescriptionRow[];
  labs: LabTest[];
  patient: Pick<PatientInfo, "age" | "allergies">;
  transcript: TranscriptLine[];
}

const SEVERITY_RANK: Record<FindingSeverity, number> = { critical: 0, major: 1, minor: 2 };

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

interface ResolvedRow {
  row: PrescriptionRow;
  drug: DrugRecord;
  molecule: string;
}

function resolveRows(rows: PrescriptionRow[]): ResolvedRow[] {
  const out: ResolvedRow[] = [];
  for (const row of rows) {
    const drug =
      getDrugById(row.drugId) ??
      (row.drugId ? undefined : matchDrug(row.rawText || row.brand).drug);
    if (drug) out.push({ row, drug, molecule: drug.molecule });
  }
  return out.toSorted((a, b) => a.row.line - b.row.line || a.row.id.localeCompare(b.row.id));
}

const norm = normalizeForCommand;
const keyOf = (s: string): string =>
  s
    .trim()
    .toLowerCase()
    .replace(/[\s_]+/g, "-");
const wordsOf = (s: string): string => s.toLowerCase().replace(/[_-]+/g, " ");
const rowLabel = (r: ResolvedRow): string => `${r.row.brand || r.drug.brand} (${r.molecule})`;

function lineHit(transcript: TranscriptLine[], needle: string): TranscriptLine[] {
  const n = norm(needle);
  if (n.length < 3) return [];
  return transcript.filter((l) => !l.filtered && norm(l.text).includes(n));
}

/** The transcript line that produced a symptom chip. */
function lineIdsForChip(chip: SymptomChip, transcript: TranscriptLine[]): string[] {
  const hits = lineHit(transcript, chip.source);
  if (hits.length === 0) return [];
  const exact = hits.find((l) => l.ts === chip.firstSeenTs);
  return [(exact ?? hits[0]).id];
}

/** The transcript line (preferably the doctor's dictation) that produced a row. */
function lineIdsForRow(r: ResolvedRow, transcript: TranscriptLine[]): string[] {
  for (const needle of [r.row.rawText, r.row.brand, r.drug.brand, r.molecule]) {
    if (!needle) continue;
    const hits = lineHit(transcript, needle);
    if (hits.length === 0) continue;
    const doctor = hits.filter((l) => l.speaker === "doctor");
    const pool = doctor.length > 0 ? doctor : hits;
    return [pool[pool.length - 1].id];
  }
  return [];
}

const uniq = (xs: string[]): string[] => [...new Set(xs)];

interface ConditionHit {
  chips: SymptomChip[];
  differentials: Differential[];
  diagnosis: string | null;
}

function conditionHit(
  conditions: string[],
  input: SecondOpinionInput,
  active: SymptomChip[],
): ConditionHit {
  const chips = active.filter((s) => conditions.includes(s.key));
  const differentials = input.differentials.filter((d) => conditions.includes(d.id));
  const dx = input.diagnosis ? wordsOf(input.diagnosis) : "";
  const diagnosis =
    dx && conditions.some((c) => dx.includes(wordsOf(c))) ? (input.diagnosis as string) : null;
  return { chips, differentials, diagnosis };
}

const hasHit = (h: ConditionHit): boolean =>
  h.chips.length > 0 || h.differentials.length > 0 || h.diagnosis !== null;

/** Symptom chips that explain a differential (protocol triggers actually heard). */
function chipsForDifferential(d: Differential, active: SymptomChip[]): SymptomChip[] {
  const triggers = PROTOCOLS.find((p) => p.id === d.id)?.triggers ?? [];
  return active.filter((s) => triggers.includes(s.key));
}

function isExcluded(rule: ContraRule, input: SecondOpinionInput, active: SymptomChip[]): boolean {
  const { excludes, excludeFeverMinDays } = rule.trigger;
  const dx = input.diagnosis ? wordsOf(input.diagnosis) : "";
  if (
    excludes?.some((e) => active.some((s) => s.key === e) || (dx !== "" && dx.includes(wordsOf(e))))
  ) {
    return true;
  }
  if (excludeFeverMinDays !== undefined) {
    return active.some((s) => s.key === "fever" && (s.durationDays ?? 0) >= excludeFeverMinDays);
  }
  return false;
}

function reasonFromHit(hit: ConditionHit): string[] {
  const steps: string[] = [];
  if (hit.differentials.length > 0) {
    steps.push(
      `Differential: ${hit.differentials.map((d) => `${d.name} (${d.likelihood})`).join(", ")}.`,
    );
  }
  if (hit.diagnosis) steps.push(`Diagnosis recorded: ${hit.diagnosis}.`);
  if (hit.chips.length > 0) {
    steps.push(`Heard: ${uniq(hit.chips.map((c) => c.term)).join(", ")}.`);
  }
  return steps;
}

/* ------------------------------------------------------------------ */
/* Finding builder                                                     */
/* ------------------------------------------------------------------ */

function finding(
  rule: ContraRule,
  rowId: string | null,
  reasoning: string[],
  transcriptLineIds: string[],
  rowIds: string[],
): SecondOpinionFinding {
  return {
    id: `${rule.id}:${rowId ?? "consult"}`,
    ruleId: rule.id,
    severity: rule.severity,
    title: rule.title,
    reasoning: [...reasoning.slice(0, 3), rule.rationale],
    citations: {
      transcriptLineIds: uniq(transcriptLineIds),
      rowIds: uniq(rowIds),
      ruleIds: [rule.id],
    },
    suggestion: rule.suggestion,
    source: rule.source,
    status: "open",
  };
}

/* ------------------------------------------------------------------ */
/* Per-kind evaluators                                                 */
/* ------------------------------------------------------------------ */

interface Ctx {
  input: SecondOpinionInput;
  active: SymptomChip[];
  rows: ResolvedRow[];
}

function conditionLines(hit: ConditionHit, ctx: Ctx): string[] {
  const chips = [...hit.chips];
  for (const d of hit.differentials) chips.push(...chipsForDifferential(d, ctx.active));
  return uniq(chips.flatMap((c) => lineIdsForChip(c, ctx.input.transcript)));
}

/** drug_disease + stewardship: heard condition AND prescribed molecule. */
function evalConditionDrug(rule: ContraRule, ctx: Ctx): SecondOpinionFinding[] {
  const { conditions = [], molecules = [] } = rule.trigger;
  const hit = conditionHit(conditions, ctx.input, ctx.active);
  if (!hasHit(hit) || isExcluded(rule, ctx.input, ctx.active)) return [];
  const condSteps = reasonFromHit(hit).slice(0, 2); // leaves room for the drug step + rationale
  const condLines = conditionLines(hit, ctx);
  return ctx.rows
    .filter((r) => molecules.includes(r.molecule))
    .map((r) =>
      finding(
        rule,
        r.row.id,
        [...condSteps, `Prescribed: ${rowLabel(r)} on line ${r.row.line}.`],
        [...condLines, ...lineIdsForRow(r, ctx.input.transcript)],
        [r.row.id],
      ),
    );
}

function evalAge(rule: ContraRule, ctx: Ctx): SecondOpinionFinding[] {
  const { molecules = [], maxAgeYears } = rule.trigger;
  const age = ctx.input.patient.age;
  if (age === null || age === undefined || maxAgeYears === undefined || age >= maxAgeYears)
    return [];
  return ctx.rows
    .filter((r) => molecules.includes(r.molecule))
    .map((r) =>
      finding(
        rule,
        r.row.id,
        [
          `Patient age is ${age} years (rule applies under ${maxAgeYears}).`,
          `Prescribed: ${rowLabel(r)} on line ${r.row.line}.`,
        ],
        lineIdsForRow(r, ctx.input.transcript),
        [r.row.id],
      ),
    );
}

function evalAllergy(rule: ContraRule, ctx: Ctx, coveredRows: Set<string>): SecondOpinionFinding[] {
  const allergies = (ctx.input.patient.allergies ?? []).map(keyOf).filter(Boolean);
  if (allergies.length === 0) return [];
  const { conditions = [], molecules = [] } = rule.trigger;
  const exact = conditions[0] === "*";
  const out: SecondOpinionFinding[] = [];
  for (const r of ctx.rows) {
    let matched: string | undefined;
    if (exact) {
      if (coveredRows.has(r.row.id)) continue;
      const names = [r.molecule, r.drug.brand, ...r.drug.aliases].map(keyOf);
      matched = allergies.find((a) => names.includes(a));
    } else if (molecules.includes(r.molecule)) {
      const keys = conditions.map(keyOf);
      matched = allergies.find((a) => keys.includes(a));
    }
    if (!matched) continue;
    coveredRows.add(r.row.id);
    out.push(
      finding(
        rule,
        r.row.id,
        [
          `Recorded allergy: ${matched.replace(/-/g, " ")}.`,
          `Prescribed: ${rowLabel(r)} on line ${r.row.line}.`,
        ],
        [
          ...lineHit(ctx.input.transcript, matched.replace(/-/g, " ")).map((l) => l.id),
          ...lineIdsForRow(r, ctx.input.transcript),
        ],
        [r.row.id],
      ),
    );
  }
  return out;
}

function evalMissingTest(rule: ContraRule, ctx: Ctx): SecondOpinionFinding[] {
  const { conditions = [], expects = [], minDurationDays = 0 } = rule.trigger;
  const chips = ctx.active.filter(
    (s) => conditions.includes(s.key) && (s.durationDays ?? 0) >= minDurationDays,
  );
  if (chips.length === 0 || isExcluded(rule, ctx.input, ctx.active)) return [];
  const wanted = expects.map((e) => e.toLowerCase());
  const ordered = ctx.input.labs.some((l) => wanted.includes(l.name.toLowerCase()));
  if (ordered) return [];
  const longest = chips.reduce((a, b) => ((b.durationDays ?? 0) > (a.durationDays ?? 0) ? b : a));
  return [
    finding(
      rule,
      null,
      [
        `Heard: ${longest.term} for ${longest.durationDays} days.`,
        `None of ${expects.join(" / ")} ordered (${ctx.input.labs.length} test(s) on the list).`,
      ],
      chips.flatMap((c) => lineIdsForChip(c, ctx.input.transcript)),
      [],
    ),
  ];
}

function evalMissingDrug(rule: ContraRule, ctx: Ctx): SecondOpinionFinding[] {
  const { conditions = [], expects = [] } = rule.trigger;
  const hit = conditionHit(conditions, ctx.input, ctx.active);
  if (!hasHit(hit) || isExcluded(rule, ctx.input, ctx.active)) return [];
  if (ctx.rows.some((r) => expects.includes(r.molecule))) return [];
  return [
    finding(
      rule,
      null,
      [
        ...reasonFromHit(hit),
        `No ${expects.join(" / ").toUpperCase()} on the prescription (${ctx.rows.length} line(s)).`,
      ],
      conditionLines(hit, ctx),
      [],
    ),
  ];
}

function evalDrugDrug(rule: ContraRule, ctx: Ctx): SecondOpinionFinding[] {
  const { molecules = [], withMolecules = [] } = rule.trigger;
  const later = (a: ResolvedRow, b: ResolvedRow) =>
    a.row.line > b.row.line || (a.row.line === b.row.line && a.row.id > b.row.id) ? a : b;
  // anchor (later row of the pair) -> earlier partners
  const byAnchor = new Map<string, { anchor: ResolvedRow; partners: Map<string, ResolvedRow> }>();
  for (const a of ctx.rows.filter((r) => molecules.includes(r.molecule))) {
    for (const b of ctx.rows.filter((r) => withMolecules.includes(r.molecule))) {
      if (a.row.id === b.row.id || a.molecule === b.molecule) continue;
      const anchor = later(a, b);
      const partner = anchor === a ? b : a;
      const entry = byAnchor.get(anchor.row.id) ?? { anchor, partners: new Map() };
      entry.partners.set(partner.row.id, partner);
      byAnchor.set(anchor.row.id, entry);
    }
  }
  return [...byAnchor.values()].map(({ anchor, partners }) => {
    const ps = [...partners.values()].toSorted((x, y) => x.row.line - y.row.line);
    const all = [...ps, anchor];
    return finding(
      rule,
      anchor.row.id,
      [`Prescribed together: ${all.map((r) => `${rowLabel(r)} line ${r.row.line}`).join(" + ")}.`],
      all.flatMap((r) => lineIdsForRow(r, ctx.input.transcript)),
      all.map((r) => r.row.id),
    );
  });
}

/* ------------------------------------------------------------------ */
/* Entry point                                                         */
/* ------------------------------------------------------------------ */

export function secondOpinion(input: SecondOpinionInput): SecondOpinionFinding[] {
  const ctx: Ctx = {
    input,
    active: input.symptoms.filter((s) => !s.negated),
    rows: resolveRows(input.rows),
  };
  const coveredByAllergy = new Set<string>();
  const out: SecondOpinionFinding[] = [];

  // Specific allergy rules first, so the generic exact-drug rule only fills gaps.
  const allergyRules = RULES.filter((r) => r.kind === "allergy").toSorted(
    (a, b) => Number(a.trigger.conditions?.[0] === "*") - Number(b.trigger.conditions?.[0] === "*"),
  );
  for (const rule of allergyRules) out.push(...evalAllergy(rule, ctx, coveredByAllergy));

  for (const rule of RULES) {
    switch (rule.kind) {
      case "drug_disease":
      case "stewardship":
        out.push(...evalConditionDrug(rule, ctx));
        break;
      case "age":
        out.push(...evalAge(rule, ctx));
        break;
      case "missing_test":
        out.push(...evalMissingTest(rule, ctx));
        break;
      case "missing_drug":
        out.push(...evalMissingDrug(rule, ctx));
        break;
      case "drug_drug":
        out.push(...evalDrugDrug(rule, ctx));
        break;
      case "allergy":
        break; // handled above
    }
  }

  return out.toSorted(
    (a, b) =>
      SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity] ||
      a.ruleId.localeCompare(b.ruleId) ||
      a.id.localeCompare(b.id),
  );
}
