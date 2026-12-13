import { describe, expect, it } from "vitest";
import type { LlmAnalysis } from "@/lib/clinical/schemas";
import { createInitialState } from "../initial";
import { workflowReducer } from "../reducer";
import type { WorkflowState } from "../types";

/**
 * The doctor writes the parchi. A cloud (Gemini) analysis may only ADD what the doctor's own
 * dictated lines of this consult support; anything else is dropped silently.
 */

let n = 0;
function say(s: WorkflowState, speaker: "doctor" | "patient", text: string): WorkflowState {
  n += 1;
  return workflowReducer(s, {
    type: "UTTERANCE",
    line: { id: `g-${n}`, speaker, text, lang: "en-IN", ts: 2_000_000 + n * 1000 },
    source: "mic",
  });
}

/** Doctor dictates Dolo (local parser handles it), then a line the local parser misses. */
function base(extraDoctor: string[] = [], extraPatient: string[] = []): WorkflowState {
  let s = workflowReducer(createInitialState(), { type: "NEW_PATIENT", now: 2_000_000 });
  // the patient speaks during the history, before the doctor starts dictating
  for (const t of extraPatient) s = say(s, "patient", t);
  s = say(s, "doctor", "write parchi");
  s = say(s, "doctor", "Tab Dolo 650 TDS for 3 days");
  for (const t of extraDoctor) s = say(s, "doctor", t);
  return s;
}

const analysis = (over: Partial<LlmAnalysis>): LlmAnalysis => ({
  speaker: "doctor",
  gloss: null,
  symptoms: [],
  askedKeys: [],
  diagnosis: null,
  rxRows: [],
  labs: [],
  advice: [],
  ...over,
});
const apply = (s: WorkflowState, a: LlmAnalysis): WorkflowState =>
  workflowReducer(s, { type: "APPLY_LLM", mode: "dictation", now: 9_000_000, analysis: a });

const azithral = {
  rawText: "Tab Azithral 500 OD 3 days",
  drugName: "Azithral 500",
  strengthMg: 500,
  frequency: "OD" as const,
  durationDays: 3,
  meal: "after_food" as const,
};

describe("cloud merge grounding", () => {
  it("an undictated drug, lab, advice item and diagnosis adds nothing", () => {
    const s0 = base();
    const s = apply(
      s0,
      analysis({
        diagnosis: "Dengue fever",
        rxRows: [azithral],
        labs: ["CBC", "Dengue NS1 Antigen"],
        advice: [{ spoken: "Complete bed rest", en: "Strict bed rest." }],
      }),
    );
    expect(s.rows.map((r) => r.brand)).toEqual(s0.rows.map((r) => r.brand));
    expect(s.rows).toHaveLength(1);
    expect(s.labs).toEqual([]);
    expect(s.advice).toEqual([]);
    expect(s.diagnosis).toBe(s0.diagnosis);
    expect(s.diagnosis ?? "").not.toMatch(/dengue/i);
  });

  it("a drug only the PATIENT said is never added", () => {
    const s = apply(
      base([], ["Doctor mujhe Azithral chahiye"]),
      analysis({ rxRows: [azithral] }),
    );
    expect(s.rows).toHaveLength(1);
    expect(s.rows.some((r) => /azithral/i.test(r.brand))).toBe(false);
  });

  it("a drug the doctor said that the local parser missed is still added as a gemini row", () => {
    const s0 = base(["Dolo ke saath Azithral bhi dena"]);
    expect(s0.rows).toHaveLength(1); // local parser missed it
    const s = apply(s0, analysis({ rxRows: [azithral] }));
    const row = s.rows.find((r) => /azithral/i.test(r.brand));
    expect(row).toBeDefined();
    expect(row?.source).toBe("gemini");
  });

  it("null frequency and meal stay 'not said' (OD / any), never guessed", () => {
    const s = apply(
      base(["Dolo ke saath Azithral bhi dena"]),
      analysis({
        rxRows: [{ ...azithral, strengthMg: null, frequency: null, durationDays: null, meal: null }],
      }),
    );
    const row = s.rows.find((r) => /azithral/i.test(r.brand));
    expect(row).toBeDefined();
    expect(row).toMatchObject({ frequency: "OD", meal: "any", durationDays: null });
  });

  it("a lab, advice and diagnosis the doctor did say are kept", () => {
    const s = apply(
      base(["CBC karwao", "Fir milte hain teen din baad"]),
      analysis({
        labs: ["CBC"],
        advice: [{ spoken: "fir milte hain teen din baad", en: "Review after 3 days." }],
      }),
    );
    expect(s.labs.map((l) => l.name)).toContain("CBC");
    expect(s.advice.map((a) => a.source)).toContain("gemini");
  });
});
