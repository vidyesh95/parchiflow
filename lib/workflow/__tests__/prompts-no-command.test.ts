import { describe, expect, it } from "vitest";
import { SCENARIOS } from "@/data/scenarios";
import contraData from "@/data/contraindications.json";
import type { ContraRule } from "@/lib/contracts";
import {
  createIdGenerator,
  detectCommand,
  findingPrompt,
  resolveFindingAnswer,
  resolveFindingByVoice,
  parseDictation,
  resolveByVoice,
  validateRows,
} from "@/lib/clinical";
import type { PrescriptionRow, SafetyFlag } from "@/lib/clinical";
import {
  COMMIT_PROMPT,
  REVIEW_PROMPT,
  START_PROMPT,
  commitPrompt,
  reminderPrompt,
} from "../reducer";

/**
 * Anything the app speaks can be heard back by the mic (PA, speakers). A spoken
 * string that parses as a voice command could auto-sync or delete a line, so
 * none of them may.
 */
const nextId = createIdGenerator();

function rowsFor(text: string, age: number, weightKg?: number): PrescriptionRow[] {
  const rows = parseDictation(text, "en-IN").rows.map((r, i) => ({
    ...r,
    id: nextId("row"),
    line: i + 1,
    flags: [],
    confirmed: false,
  }));
  return validateRows(rows, { age, weightKg });
}

const DICTATIONS: Array<[string, number, number?]> = [
  ["Tab Azithro 500 OD for 3 days", 40],
  ["Tab Glimpiride 1 OD for 5 days", 40],
  ["Tab Paracetamol 2000 TDS for 3 days", 40],
  ["Tab Dolo 650 QID for 3 days", 8, 20],
  ["Tab Zzyzx 10 OD for 3 days", 40],
  ["Tab Pan 40 OD for 5 days. Cap Pan-D 40 OD for 5 days", 40],
  ["Tab Dolo 650 TDS. Tab Dolo 650 BD. Tab Zzyzx 10 OD. Tab Azithro 500 OD", 6, 18],
  ["Tab Cetrizine 10 HS", 35],
  ["Syp Pan 3 BD", 5],
];

function allFlags(): SafetyFlag[] {
  const flags: SafetyFlag[] = [];
  for (const [text, age, weight] of DICTATIONS) {
    for (const row of rowsFor(text, age, weight)) flags.push(...row.flags);
  }
  for (const sc of SCENARIOS) {
    for (const line of sc.lines) {
      if (line.speaker !== "doctor" || line.noise) continue;
      for (const row of rowsFor(line.text, 40)) flags.push(...row.flags);
    }
  }
  return flags;
}

const FLAGS = allFlags();
// Second Opinion prompts: every critical rule, with a range of drug names.
const CRITICAL_RULES = (contraData as unknown as ContraRule[]).filter(
  (r) => r.severity === "critical",
);
const FINDING_PROMPTS = CRITICAL_RULES.flatMap((r) =>
  [
    "Ibuprofen",
    "Aspirin",
    "Amoxicillin clavulanate",
    "Mefenamic acid",
    "Ciprofloxacin",
    "Azithromycin",
  ].map((d) => findingPrompt({ ruleId: r.id, title: r.title }, d)),
).concat(findingPrompt({ ruleId: "unknown-rule", title: "x" }, "Ibuprofen"));
// Every other string the assistant speaks: findings with context, acknowledgements, reminder, commit per language.
const CONSULT_PROMPTS = [
  findingPrompt({ ruleId: "fq-child", title: "" }, "Ciprofloxacin", { age: 8 }),
  findingPrompt({ ruleId: "aspirin-child", title: "" }, "Aspirin", { age: 11 }),
  findingPrompt({ ruleId: "fever-no-workup", title: "" }, "", {
    days: 4,
    labs: ["CBC", "Dengue NS1 Antigen", "Malaria parasite (MP) smear / RDT"],
  }),
  findingPrompt({ ruleId: "fever-no-workup", title: "" }, ""),
  findingPrompt({ ruleId: "gastroenteritis-no-ors", title: "" }, ""),
];
const ACKS = [
  "Dropped.",
  "Dropped. Paracetamol stays for fever.",
  "Ordered.",
  "ORS is on the prescription.",
  "Understood. Ibuprofen stays; your reason is logged.",
  "Understood. Ibuprofen stays.",
  "Understood. Noted.",
];
const ASSISTANT: string[] = [
  START_PROMPT,
  reminderPrompt("Ibuprofen"),
  reminderPrompt(null),
  ...(["en-IN", "hi-IN", "mr-IN", "ta-IN", "gu-IN", "te-IN", "kn-IN", "ml-IN"] as const).map(
    commitPrompt,
  ),
  ...CONSULT_PROMPTS,
  ...ACKS,
];
const SPOKEN: string[] = [
  REVIEW_PROMPT,
  COMMIT_PROMPT,
  ...ASSISTANT,
  ...FLAGS.map((f) => f.prompt),
  ...FINDING_PROMPTS,
];
/** Command words plus yes / no answer words: the mic must never mistake the assistant for the doctor. */
const BANNED =
  /accept|override|confirm|keep|delete|change|done|write|parchi|remove|add\b|\b(yes|yeah|haan|ha|ok|okay|no|nahi|sure)\b|take it off|hata|kar do|go ahead|do it/i;
const BLOCKED = new Set(["start_dictation", "done", "confirm", "delete_line", "new_patient"]);

describe("spoken prompts never parse as voice commands", () => {
  it("covers every safety flag kind", () => {
    const kinds = new Set(FLAGS.map((f) => f.kind));
    for (const k of ["lasa", "overdose", "unknown_drug", "duplicate", "peds_unverified"]) {
      expect(kinds.has(k as SafetyFlag["kind"])).toBe(true);
    }
  });

  it.each([...new Set(SPOKEN)])("%s", (text) => {
    const cmd = detectCommand(text);
    expect(cmd === null || !BLOCKED.has(cmd.type)).toBe(true);
    expect(cmd).toBeNull();
    // Prompts that name a drug can echo-match a "replace" option by design (the echo
    // guard covers that); they must never resolve to a keep/delete answer, and the
    // non-drug prompts must not resolve at all.
    for (const f of FLAGS) {
      const hit = resolveByVoice(text, [f]);
      if (!hit) continue;
      const opt = f.options[hit.optionIndex];
      expect(opt?.action).toBe("replace");
    }
    // Never an answer to the open question either (checked with the window open).
    expect(resolveFindingAnswer(text)).toBeNull();
    const flagsToCheck = text === REVIEW_PROMPT || text === COMMIT_PROMPT ? FLAGS : [];
    for (const f of flagsToCheck) expect(resolveByVoice(text, [f])).toBeNull();
  });
});

describe("Second Opinion prompts", () => {
  it("covers every critical rule", () => {
    expect(CRITICAL_RULES.length).toBeGreaterThanOrEqual(10);
  });

  it.each([...new Set(FINDING_PROMPTS)])("%s", (text) => {
    expect(text.startsWith("Doctor, ")).toBe(true);
    expect(text.endsWith("?")).toBe(true);
    expect(detectCommand(text)).toBeNull();
    expect(resolveFindingByVoice(text)).toBeNull();
    expect(resolveFindingAnswer(text)).toBeNull();
    expect(text).not.toMatch(BANNED);
  });
});

describe("assistant speech is free of command and answer words", () => {
  it.each([...new Set([REVIEW_PROMPT, COMMIT_PROMPT, ...ASSISTANT, ...CONSULT_PROMPTS])])(
    "%s",
    (text) => {
      expect(text).not.toMatch(BANNED);
      expect(detectCommand(text)).toBeNull();
      expect(resolveFindingByVoice(text)).toBeNull();
      expect(resolveFindingAnswer(text)).toBeNull();
    },
  );

  it("LASA and overdose questions keep the information and pass the banned list", () => {
    const lasa = FLAGS.find((f) => f.kind === "lasa");
    const od = FLAGS.find((f) => f.kind === "overdose");
    expect(lasa?.prompt).toMatch(/^Doctor, did you mean .+ or .+\?$/);
    expect(lasa?.prompt).not.toMatch(BANNED);
    expect(od?.prompt).toMatch(
      /^Doctor, .+ \d+ milligrams a day is above the .+ limit\. What dose should it be\?$/,
    );
    expect(od?.prompt).not.toMatch(BANNED);
  });
});
