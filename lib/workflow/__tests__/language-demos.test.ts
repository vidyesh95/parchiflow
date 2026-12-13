import { describe, expect, it } from "vitest";
import { fromState, runVerifiers, summarize } from "@/lib/verify";
import type { WorkflowState } from "../types";
import { playScenario } from "./scenario-player";

/**
 * The five "More languages" simulator demos (docs/language-demos.md), played line by line through
 * the real reducer with the language detected from each line's text, exactly as the cockpit does.
 */

const said = (s: WorkflowState) => s.effects.flatMap((e) => (e.type === "speak" ? [e.text] : []));
const allSaid = (snaps: WorkflowState[]) => snaps.flatMap(said);
const symptom = (s: WorkflowState, key: string) => s.symptoms.find((x) => x.key === key);
const askedNudges = (s: WorkflowState) => s.nudges.filter((n) => n.asked).map((n) => n.id);
const lineIndex = (texts: string[], start: string) => texts.findIndex((t) => t.startsWith(start));

function verified(s: WorkflowState) {
  const { passed, total } = summarize(runVerifiers(fromState(s)));
  return { passed, total };
}

describe("kannada-dengue", () => {
  const { scenario, snaps } = playScenario("kannada-dengue");
  const texts = scenario.lines.map((l) => l.text);
  const last = snaps.at(-1)!;

  it("reads the Kannada patient: fever x4 days, body ache, then headache and eye pain", () => {
    const afterAnswer = snaps[lineIndex(texts, "ಹೌದು")]!;
    expect(symptom(afterAnswer, "fever")?.durationDays).toBe(4);
    expect(afterAnswer.symptoms.map((x) => x.key)).toEqual(
      expect.arrayContaining(["myalgia", "headache", "retro_orbital"]),
    );
    expect(afterAnswer.differentials[0]?.id).toBe("dengue");
    expect(afterAnswer.patient.lang).toBe("kn-IN");
  });

  it("the doctor's English questions (spoken to him in Kannada) close the dengue nudges", () => {
    expect(askedNudges(snaps[lineIndex(texts, "Any bleeding")]!)).toEqual(
      expect.arrayContaining(["dengue.retro_orbital", "dengue.bleeding"]),
    );
    expect(symptom(snaps[lineIndex(texts, "ಇಲ್ಲ")]!, "bleeding")).toBeUndefined();
  });

  it("speaks the misheard check, the dengue question, the drop, and syncs in Kannada", () => {
    expect(allSaid(snaps)).toEqual([
      "Doctor, I may have misheard line 2. Did you mean Dolo 650?",
      "Doctor, Ibuprofen may worsen bleeding in suspected dengue. Paracetamol already covers the fever. Shall I drop Ibuprofen?",
      "Dropped. Paracetamol stays for fever.",
      "Prescription synced. Family instructions are ready in Kannada.",
    ]);
    expect(last.rows.map((r) => r.drugId)).toEqual(["dolo-650"]);
    expect(last.labs.map((l) => l.name)).toEqual(["CBC", "Dengue NS1 Antigen"]);
    expect(last.stage).toBe("COMMITTED");
  });

  it("verifies fully", () => {
    const v = verified(last);
    expect(v.passed).toBe(v.total);
  });
});

describe("tamil-child", () => {
  const { scenario, snaps } = playScenario("tamil-child");
  const texts = scenario.lines.map((l) => l.text);
  const last = snaps.at(-1)!;

  it("reads the Tamil mother: fever x2 days, diarrhoea, no vomiting, belly pain", () => {
    const s = snaps[lineIndex(texts, "வயிறு")]!;
    expect(symptom(s, "fever")?.durationDays).toBe(2);
    expect(s.symptoms.some((x) => /diarr|loose/.test(x.key))).toBe(true);
    expect(symptom(s, "vomiting")?.negated ?? true).toBe(true);
    expect(s.symptoms.some((x) => /abdominal|belly|stomach/.test(x.key) && !x.negated)).toBe(true);
    expect(s.patient.lang).toBe("ta-IN");
  });

  it("swaps Ciprofloxacin for Zinc and syncs in Tamil", () => {
    expect(allSaid(snaps)).toEqual([
      "Doctor, Ciprofloxacin is not recommended for a 6-year-old. Shall I replace it with Zinc 20 mg for 14 days?",
      "Swapped. Zinc 20 mg, once a day for 14 days.",
      "Prescription synced. Family instructions are ready in Tamil.",
    ]);
    expect(last.rows.map((r) => r.drugId)).toContain("zinc-20-dt");
    expect(last.rows.map((r) => r.drugId)).not.toContain("ciplox-500");
    expect(last.stage).toBe("COMMITTED");
    const v = verified(last);
    expect(v.passed).toBe(v.total);
  });
});

describe("telugu-throat", () => {
  const { scenario, snaps } = playScenario("telugu-throat");
  const texts = scenario.lines.map((l) => l.text);
  const last = snaps.at(-1)!;

  it("reads the Telugu patient: sore throat x2 days, cough, fever, no breathlessness", () => {
    const s = snaps[lineIndex(texts, "కొంచెం")]!;
    expect(symptom(s, "sore_throat")?.durationDays).toBe(2);
    expect(s.symptoms.map((x) => x.key)).toEqual(expect.arrayContaining(["cough", "fever"]));
    expect(symptom(s, "fever")?.negated).toBe(false);
    expect(askedNudges(snaps[lineIndex(texts, "Any fever")]!)).toEqual(
      expect.arrayContaining(["urti.fever"]),
    );
    expect(s.patient.lang).toBe("te-IN");
  });

  it("asks the look-alike question, deletes line 2, logs the override, syncs in Telugu", () => {
    expect(allSaid(snaps)).toEqual([
      "Doctor, did you mean Azithromycin 500mg or Erythromycin?",
      "Understood. Azithromycin stays; your reason is logged.",
      "Prescription synced. Family instructions are ready in Telugu.",
    ]);
    expect(last.rows.map((r) => r.drugId)).toEqual(["azithral-500"]);
    expect(last.findings.find((f) => f.ruleId === "urti-antibiotic")).toMatchObject({
      status: "overridden",
      overrideReason: "tonsils have pus",
    });
    expect(last.stage).toBe("COMMITTED");
  });
});

describe("gujarati-allergy", () => {
  const { scenario, snaps } = playScenario("gujarati-allergy");
  const texts = scenario.lines.map((l) => l.text);
  const last = snaps.at(-1)!;

  it("reads the Gujarati patient: sore throat x3 days, fever, swallowing pain, no cough", () => {
    const s = snaps[lineIndex(texts, "હા,")]!;
    expect(symptom(s, "sore_throat")?.durationDays).toBe(3);
    expect(symptom(s, "fever")?.negated).toBe(false);
    expect(symptom(s, "cough")?.negated ?? true).toBe(true);
    expect(s.patient.lang).toBe("gu-IN");
  });

  it("confirms Panto, catches the penicillin allergy, re-adds an antibiotic by voice, syncs in Gujarati", () => {
    expect(allSaid(snaps)).toEqual([
      "Doctor, I may have misheard line 2. Did you mean Pan 40 or Pan-D 40?",
      "Doctor, Amoxicillin clavulanate conflicts with the recorded allergy. Shall I drop it from the prescription?",
      "Dropped. If an antibiotic is needed, choose a non-penicillin.",
      "Prescription synced. Family instructions are ready in Gujarati.",
    ]);
    expect(last.rows.map((r) => r.drugId)).toEqual(["pan-40", "azithral-500"]);
    expect(last.stage).toBe("COMMITTED");
    const v = verified(last);
    expect(v.passed).toBe(v.total);
  });
});

describe("malayalam-diabetic", () => {
  const { scenario, snaps } = playScenario("malayalam-diabetic");
  const texts = scenario.lines.map((l) => l.text);
  const last = snaps.at(-1)!;

  it("reads the Malayalam patient: fever x5 days, body ache, headache, eye pain", () => {
    const s = snaps[lineIndex(texts, "ഉണ്ട്")]!;
    expect(symptom(s, "fever")?.durationDays).toBe(5);
    expect(s.symptoms.map((x) => x.key)).toEqual(
      expect.arrayContaining(["myalgia", "headache", "retro_orbital"]),
    );
    expect(askedNudges(snaps[lineIndex(texts, "Any headache")]!)).toEqual(
      expect.arrayContaining(["dengue.retro_orbital"]),
    );
    expect(s.patient.lang).toBe("ml-IN");
  });

  it("asks the Glycomet look-alike, swaps Ibuprofen for Paracetamol, orders tests, syncs in Malayalam", () => {
    expect(allSaid(snaps)).toEqual([
      "Doctor, did you mean Metformin 500mg or Metronidazole?",
      "Doctor, Ibuprofen may worsen bleeding in suspected dengue. Shall I replace it with Paracetamol 650?",
      "Swapped. Paracetamol 650, three times a day.",
      "Prescription synced. Family instructions are ready in Malayalam.",
    ]);
    expect(last.rows.map((r) => r.drugId)).toEqual(["dolo-650", "glycomet-500"]);
    expect(last.labs.map((l) => l.name)).toEqual(["CBC", "Dengue NS1 Antigen"]);
    expect(last.stage).toBe("COMMITTED");
    const v = verified(last);
    expect(v.passed).toBe(v.total);
  });
});

describe("english-throat", () => {
  const { scenario, snaps } = playScenario("english-throat");
  const texts = scenario.lines.map((l) => l.text);
  const last = snaps.at(-1)!;

  it("reads an English consult: sore throat x3 days, fever, cough, swallowing pain, no breathlessness", () => {
    const s = snaps[lineIndex(texts, "No breathlessness")]!;
    expect(symptom(s, "sore_throat")?.durationDays).toBe(3);
    expect(s.symptoms.map((x) => x.key)).toEqual(expect.arrayContaining(["fever", "cough"]));
    expect(symptom(s, "dyspnoea")?.negated ?? true).toBe(true);
    expect(s.patient.lang).toBe("en-IN");
    expect(scenario.lines.some((l) => l.en || l.interp)).toBe(false);
  });

  it("asks the look-alike, then the misheard check, logs the override, syncs in English", () => {
    expect(allSaid(snaps)).toEqual([
      "Doctor, did you mean Azithromycin 500mg or Erythromycin?",
      "Doctor, I may have misheard line 2. Did you mean Dolo 650?",
      "Understood. Azithromycin stays; your reason is logged.",
      "Prescription synced. Family instructions are ready in English.",
    ]);
    expect(last.rows.map((r) => r.drugId)).toEqual(["azithral-500", "dolo-650"]);
    expect(last.stage).toBe("COMMITTED");
    const v = verified(last);
    expect(v.passed).toBe(v.total);
  });
});
