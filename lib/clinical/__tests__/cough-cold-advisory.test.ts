import { describe, expect, it } from "vitest";
import { createInitialState } from "@/lib/workflow/initial";
import { workflowReducer } from "@/lib/workflow/reducer";
import type { InputSource, WorkflowState } from "@/lib/workflow/types";
import { createIdGenerator, detectCommand, findingPrompt, parseDictation } from "@/lib/clinical";
import { getDrugById } from "@/lib/clinical/drug-matcher";
import { secondOpinion } from "@/lib/clinical/second-opinion";
import type { PrescriptionRow } from "@/lib/clinical/types";

const CPM = "cpm-phenylephrine-drops";

function row(drugId: string): PrescriptionRow {
  const d = getDrugById(drugId);
  if (!d) throw new Error(`unknown drug ${drugId}`);
  return {
    id: "r1",
    line: 1,
    drugId,
    rawText: d.brand,
    form: d.form,
    brand: d.brand,
    generic: d.generic,
    strengthMg: d.strengthMg,
    frequency: "TDS",
    durationDays: 3,
    meal: "any",
    brandPriceInr: null,
    genericPriceInr: null,
    confidence: 1,
    source: "local",
    flags: [],
    confirmed: false,
  };
}

function fire(drugId: string, age: number) {
  return secondOpinion({
    symptoms: [],
    differentials: [],
    diagnosis: "common cold",
    rows: [row(drugId)],
    labs: [],
    patient: { age, allergies: [] },
    transcript: [],
  });
}
const ruleIds = (drugId: string, age: number): string[] =>
  fire(drugId, age)
    .map((f) => f.ruleId)
    .toSorted();

describe("India cough and cold advisories (DGHS under 2, CPM + phenylephrine under 4)", () => {
  it("CPM + phenylephrine drops: both critical holds at 18 months", () => {
    const out = fire(CPM, 1.5);
    expect(out.map((f) => f.ruleId).toSorted()).toEqual([
      "cough-cold-under-2",
      "cpm-phenylephrine-under-4",
    ]);
    for (const f of out) {
      expect(f.severity).toBe("critical");
      expect(f.status).toBe("open");
      expect(f.citations.rowIds).toEqual(["r1"]);
    }
  });

  it("CPM + phenylephrine drops: only the under-4 rule at 3 years", () => {
    expect(ruleIds(CPM, 3)).toEqual(["cpm-phenylephrine-under-4"]);
  });

  it("CPM + phenylephrine drops: nothing at 6 years or for an adult", () => {
    expect(ruleIds(CPM, 6)).toEqual([]);
    expect(ruleIds(CPM, 34)).toEqual([]);
  });

  it("Benadryl syrup: cough-cold-under-2 at 18 months, nothing at 6", () => {
    expect(ruleIds("benadryl-syrup", 1.5)).toEqual(["cough-cold-under-2"]);
    expect(ruleIds("benadryl-syrup", 6)).toEqual([]);
  });

  it("Ascoril LS (the only levosalbutamol entry) is held under 2 only", () => {
    expect(ruleIds("ascoril-ls", 1.5)).toEqual(["cough-cold-under-2"]);
    expect(ruleIds("ascoril-ls", 6)).toEqual([]);
  });

  it("the spoken question reads naturally and is never a voice command", () => {
    const q = (rule: string, age: number | null) =>
      findingPrompt({ ruleId: rule, title: "" }, "Chlorpheniramine phenylephrine", { age });
    expect(q("cough-cold-under-2", 1.5)).toBe(
      "Doctor, cough and cold medicine is not advised under two years, and this patient is an 18-month-old. Shall I drop Chlorpheniramine and phenylephrine?",
    );
    expect(q("cpm-phenylephrine-under-4", 3)).toBe(
      "Doctor, Chlorpheniramine and phenylephrine is not for children under four years, and this patient is a 3-year-old. Shall I drop Chlorpheniramine and phenylephrine?",
    );
    for (const rule of ["cough-cold-under-2", "cpm-phenylephrine-under-4"]) {
      for (const age of [null, 0.5, 1, 1.5, 3]) expect(detectCommand(q(rule, age))).toBeNull();
    }
  });
});

describe("parser and workflow", () => {
  it("dictated generic name resolves to the paediatric drops row", () => {
    const { rows } = parseDictation(
      "Chlorpheniramine phenylephrine drops three times a day for 3 days",
      "en-IN",
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]?.drugId).toBe(CPM);
    expect(rows[0]?.frequency).toBe("TDS");
    expect(rows[0]?.durationDays).toBe(3);
    const withForm = parseDictation("Tab CPM phenylephrine drops TDS for 3 days", "en-IN").rows;
    expect(withForm.map((r) => [r.drugId, r.frequency, r.durationDays])).toEqual([[CPM, "TDS", 3]]);
  });

  it("a typed line for an 18-month-old goes to SAFETY_HOLD; a 6-year-old does not", () => {
    const nextId = createIdGenerator();
    let n = 0;
    const run = (age: number): WorkflowState => {
      let s = workflowReducer(createInitialState(), { type: "NEW_PATIENT", now: 1_000_000 });
      s = workflowReducer(s, {
        type: "SET_PATIENT",
        patch: { age, weightKg: age < 2 ? 11 : 18 },
        now: 1_000_100,
      });
      n += 1;
      const line = {
        id: nextId("t"),
        speaker: "doctor" as const,
        text: "Tab CPM phenylephrine drops TDS for 3 days",
        lang: "en-IN" as const,
        ts: 1_001_000 + n,
      };
      s = workflowReducer(s, { type: "UTTERANCE", line, source: "text" as InputSource });
      return workflowReducer(s, { type: "TICK", now: 1_100_000 + n * 100_000 });
    };
    const toddler = run(1.5);
    expect(toddler.stage).toBe("SAFETY_HOLD");
    expect(toddler.rows.map((r) => r.drugId)).toEqual([CPM]);
    expect(toddler.patient.age).toBe(1.5);
    expect(
      toddler.findings
        .filter((f) => f.severity === "critical")
        .map((f) => f.ruleId)
        .toSorted(),
    ).toEqual(["cough-cold-under-2", "cpm-phenylephrine-under-4"]);
    const six = run(6);
    expect(six.findings.filter((f) => f.severity === "critical")).toEqual([]);
  });
});
