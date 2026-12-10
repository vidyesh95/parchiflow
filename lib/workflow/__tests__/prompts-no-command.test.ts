import { describe, expect, it } from "vitest";
import { SCENARIOS } from "@/data/scenarios";
import contraData from "@/data/contraindications.json";
import type { ContraRule } from "@/lib/contracts";
import {
  createIdGenerator,
  detectCommand,
  findingPrompt,
  resolveFindingByVoice,
  parseDictation,
  resolveByVoice,
  validateRows,
} from "@/lib/clinical";
import type { PrescriptionRow, SafetyFlag } from "@/lib/clinical";
import { COMMIT_PROMPT, REVIEW_PROMPT } from "../reducer";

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
const CRITICAL_RULES = (contraData as unknown as ContraRule[]).filter((r) => r.severity === "critical");
const FINDING_PROMPTS = CRITICAL_RULES.flatMap((r) =>
  ["Ibuprofen", "Aspirin", "Amoxicillin clavulanate", "Mefenamic acid", "Ciprofloxacin", "Azithromycin"].map((d) =>
    findingPrompt({ ruleId: r.id, title: r.title }, d),
  ),
).concat(findingPrompt({ ruleId: "unknown-rule", title: "x" }, "Ibuprofen"));
const SPOKEN: string[] = [REVIEW_PROMPT, COMMIT_PROMPT, ...FLAGS.map((f) => f.prompt), ...FINDING_PROMPTS];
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
    if (text === REVIEW_PROMPT || text === COMMIT_PROMPT) {
      for (const f of FLAGS) expect(resolveByVoice(text, [f])).toBeNull();
    }
  });
});

describe("Second Opinion prompts", () => {
  it("covers every critical rule", () => {
    expect(CRITICAL_RULES.length).toBeGreaterThanOrEqual(10);
  });

  it.each([...new Set(FINDING_PROMPTS)])("%s", (text) => {
    expect(text.startsWith("Second opinion:")).toBe(true);
    expect(detectCommand(text)).toBeNull();
    expect(resolveFindingByVoice(text)).toBeNull();
    expect(text).not.toMatch(/accept|override|confirm|keep|delete|change|done|write|parchi|remove|add\b/i);
  });
});
