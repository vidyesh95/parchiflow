import { describe, expect, it } from "vitest";
import { workflowReducer } from "@/lib/workflow/reducer";
import { fromState, verifyGrounding } from "@/lib/verify";
import { openFlags, playScenario, questions, spokenTexts } from "./scenario-player";

describe("child-mother demo through the reducer", () => {
  const { scenario, snaps } = playScenario("child-mother");
  const idx = (text: string) => scenario.lines.findIndex((l) => l.text === text);
  const afterDictation =
    snaps[idx(scenario.lines.find((l) => l.text.startsWith("Diagnosis"))!.text)]!;
  const afterAnswer = snaps[idx("Haan, badal do.")]!;
  const afterDone = snaps[idx("Done parchi")]!;

  it("marks mother and child lines so the voices and transcript labels differ", () => {
    expect(scenario.lines.filter((l) => l.role === "parent")).toHaveLength(2);
    expect(scenario.lines.filter((l) => l.role === "child")).toHaveLength(1);
    expect(scenario.patient).toMatchObject({ age: 6, sex: "F", weightKg: 18 });
  });

  it("no medicine in the dictation needs a misheard confirmation (no low_confidence flag anywhere)", () => {
    for (const snap of snaps) {
      expect(snap.rows.flatMap((r) => r.flags).filter((f) => f.kind === "low_confidence")).toEqual(
        [],
      );
    }
  });

  it("raises the gastroenteritis differential from the history", () => {
    const afterHistory = snaps[idx("Mumma, pet mein dard ho raha hai.")]!;
    expect(afterHistory.differentials.some((d) => d.id === "gastroenteritis")).toBe(true);
  });

  it("dictation: Calpol + Ciplox + ORS rows, open critical fq-child, exactly one question, nothing else open", () => {
    const brands = afterDictation.rows.map((r) => r.brand);
    expect(brands).toEqual([
      expect.stringMatching(/calpol/i),
      expect.stringMatching(/ciplox/i),
      expect.stringMatching(/ors/i),
    ]);
    const open = afterDictation.findings.filter((f) => f.status === "open");
    expect(open.map((f) => `${f.ruleId}:${f.severity}`)).toEqual(["fq-child:critical"]);
    expect(afterDictation.stage).toBe("SAFETY_HOLD");
    expect(questions(afterDictation)).toHaveLength(1);
    expect(questions(afterDictation)[0]).toMatch(/Ciplox|Ciprofloxacin/);
    expect(spokenTexts(afterDictation).filter((x) => x.endsWith("?"))).toHaveLength(1);
    // Calpol and ORS rows carry no safety flags of their own
    const ciplox = afterDictation.rows.find((r) => /ciplox/i.test(r.brand))!;
    expect(afterDictation.rows.filter((r) => r !== ciplox).flatMap((r) => r.flags)).toEqual([]);
  });

  it("raises the diarrhoea symptom from the loose-motion lines", () => {
    expect(afterDictation.symptoms.some((x) => x.key === "diarrhoea" && !x.negated)).toBe(true);
  });

  it("the question offers zinc, in full", () => {
    expect(questions(afterDictation)).toEqual([
      "Doctor, Ciprofloxacin is not recommended for a 6-year-old. Shall I replace it with Zinc 20 mg for 14 days?",
    ]);
  });

  it("'Haan, badal do.' swaps Ciplox for Zinc 20 DT (OD, 14 days, source rule), acknowledges, leaves no open critical", () => {
    expect(afterAnswer.rows.some((r) => /ciplox/i.test(r.brand))).toBe(false);
    expect(afterAnswer.rows.map((r) => r.brand)).toEqual([
      expect.stringMatching(/calpol/i),
      "Zinc 20 DT",
      expect.stringMatching(/ors/i),
    ]);
    const zinc = afterAnswer.rows[1]!;
    expect(zinc).toMatchObject({
      drugId: "zinc-20-dt",
      frequency: "OD",
      durationDays: 14,
      meal: "after_food",
      source: "rule",
      ruleId: "fq-child",
      flags: [],
    });
    expect(afterAnswer.findings.find((f) => f.ruleId === "fq-child")?.status).toBe("accepted");
    expect(
      afterAnswer.findings.filter((f) => f.status === "open" && f.severity === "critical"),
    ).toHaveLength(0);
    expect(openFlags(afterAnswer)).toEqual([]);
    expect(afterAnswer.stage).not.toBe("SAFETY_HOLD");
    expect(spokenTexts(afterAnswer)).toEqual(["Swapped. Zinc 20 mg, once a day for 14 days."]);
  });

  it("the swapped zinc row is grounded and the parchi verifies and syncs", () => {
    const g = verifyGrounding(fromState(afterAnswer));
    expect(g.passed).toBe(g.total);
    expect(afterAnswer.rows[1]!.source).toBe("rule");
    expect(afterDone.stage).toBe("COMMITTED");
    expect(afterDone.rows.some((r) => r.drugId === "zinc-20-dt")).toBe(true);
  });

  it("exactly one assistant question in the whole demo", () => {
    const asked = snaps
      .flatMap((x) => spokenTexts(x))
      .filter((x) => x.startsWith("Doctor, ") && x.endsWith("?"));
    expect(asked).toHaveLength(1);
  });

  it("Done parchi commits", () => {
    expect(afterDone.stage).toBe("COMMITTED");
  });

  it("a late Gemini analysis never puts the dropped Ciplox back", () => {
    const late = workflowReducer(afterAnswer, {
      type: "APPLY_LLM",
      mode: "dictation",
      now: 999_999,
      analysis: {
        speaker: "doctor",
        gloss: null,
        symptoms: [],
        askedKeys: [],
        diagnosis: "Acute gastroenteritis",
        rxRows: [
          {
            rawText: "Syp Calpol 250 TDS for 3 days",
            drugName: "Calpol 250",
            strengthMg: 250,
            frequency: "TDS",
            durationDays: 3,
            meal: "any",
          },
          {
            rawText: "Tab Ciplox 500 BD for 5 days",
            drugName: "Ciplox 500",
            strengthMg: 500,
            frequency: "BD",
            durationDays: 5,
            meal: "any",
          },
        ],
        labs: [],
      },
    });
    expect(afterAnswer.removedMolecules).toContain("ciprofloxacin");
    expect(late.rows.some((r) => /ciplox|cipro/i.test(r.brand))).toBe(false);
    expect(openFlags(late)).toEqual([]);
    expect(late.stage).not.toBe("SAFETY_HOLD");
  });
});
