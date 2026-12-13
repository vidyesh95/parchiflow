import { describe, expect, it } from "vitest";
import type { WorkflowState } from "../types";
import { playScenario } from "./scenario-player";

// Plays the "ramesh-stage" pitch script through the real reducer (see scenario-player.ts): the
// answer window opens when a spoken question ends. Two-stage hold: the misheard "Dola" is confirmed
// first ("Haan, Dolo 650."), only then is the dengue question asked ("Haan, hata do.").

const SECOND_OPINION = (s: WorkflowState): string[] =>
  s.effects.flatMap((e) =>
    e.type === "speak" && e.text.startsWith("Doctor, ") && e.text.endsWith("?") ? [e.text] : [],
  );
const SPOKEN = (s: WorkflowState): string[] =>
  s.effects.flatMap((e) => (e.type === "speak" ? [e.text] : []));

const MISHEARD = "Doctor, I may have misheard line 2. Did you mean Dolo 650?";
const DENGUE =
  "Doctor, Ibuprofen may worsen bleeding in suspected dengue. Paracetamol already covers the fever. Shall I drop Ibuprofen?";

const isIbuprofen = (r: { brand: string; generic: string | null }): boolean =>
  /brufen|ibuprofen/i.test(`${r.brand} ${r.generic ?? ""}`);

describe("ramesh-stage pitch script through the reducer", () => {
  const { scenario, snaps } = playScenario("ramesh-stage");
  const at = (text: string) => snaps[scenario.lines.findIndex((l) => l.text === text)]!;
  const afterSymptoms = snaps[3]!;
  const afterBleedingQ = at("Any bleeding from the gums, or black stools?");
  const afterNo = at("Nahi sir, aisa kuch nahi.");
  const afterDictation = at(scenario.lines.find((l) => l.text.startsWith("Diagnosis"))!.text);
  const afterDola = at("Haan, Dolo 650.");
  const afterAccept = at("Haan, hata do.");
  const afterAdvise = at("Advise CBC and Dengue NS1 test.");
  const afterDone = at("Done parchi");

  it("line 4: dengue differential is raised from the symptoms", () => {
    expect(afterSymptoms.differentials.some((d) => d.id === "dengue")).toBe(true);
    expect(afterSymptoms.nudges.find((n) => n.id === "dengue.bleeding")?.asked).toBe(false);
  });

  it("doctor's bleeding question closes the bleeding nudge and changes nothing else", () => {
    expect(afterBleedingQ.nudges.find((n) => n.id === "dengue.bleeding")?.asked).toBe(true);
    expect(afterBleedingQ.askedKeys).toEqual(expect.arrayContaining(["bleeding", "black_stool"]));
    // asking is not a finding: no bleeding symptom, same symptoms and differentials, no finding
    for (const s of [afterBleedingQ, afterNo]) {
      expect(s.symptoms).toEqual(afterSymptoms.symptoms);
      expect(s.differentials).toEqual(afterSymptoms.differentials);
      expect(s.findings).toEqual([]);
      expect(s.symptoms.some((x) => x.key === "bleeding" || x.key === "black_stool")).toBe(false);
    }
    expect(afterNo.nudges.find((n) => n.id === "dengue.bleeding")?.asked).toBe(true);
  });

  it("dictation: misheard Dola on line 2 is asked first; the dengue question is held back", () => {
    expect(afterDictation.rows.some(isIbuprofen)).toBe(true);
    expect(afterDictation.rows[1]!.flags.map((f) => f.kind)).toEqual(["low_confidence"]);
    expect(afterDictation.rows[1]!.line).toBe(2);
    const open = afterDictation.findings.filter(
      (f) => f.status === "open" && f.severity === "critical",
    );
    expect(open.map((f) => f.ruleId)).toEqual(["dengue-nsaid"]);
    expect(afterDictation.stage).toBe("SAFETY_HOLD");
    expect(SECOND_OPINION(afterDictation)).toEqual([MISHEARD]);
    expect(afterDictation.askedFindingId).toBeNull();
    expect(afterDictation.askedAt).toBeNull();
    expect(afterDictation.askedEffectId).toBeNull();
  });

  it("Haan, Dolo 650.: line 2 is Dolo 650, dengue-nsaid stays open and is now asked", () => {
    expect(afterDola.rows[1]).toMatchObject({
      line: 2,
      brand: "Dolo 650",
      confidence: 1,
      flags: [],
    });
    expect(afterDola.rows.some(isIbuprofen)).toBe(true);
    const f = afterDola.findings.find((x) => x.ruleId === "dengue-nsaid");
    expect(f?.status).toBe("open");
    expect(afterDola.askedFindingId).toBe(f?.id);
    expect(afterDola.stage).toBe("SAFETY_HOLD");
    expect(SECOND_OPINION(afterDola)).toEqual([DENGUE]);
  });

  it("Haan, hata do.: Ibuprofen row deleted, finding accepted, out of SAFETY_HOLD, assistant acknowledges", () => {
    expect(afterAccept.rows.some(isIbuprofen)).toBe(false);
    expect(afterAccept.rows.map((r) => r.brand)).toEqual(["Dolo 650"]);
    expect(afterAccept.findings.find((f) => f.ruleId === "dengue-nsaid")?.status).toBe("accepted");
    expect(afterAccept.stage).not.toBe("SAFETY_HOLD");
    expect(SECOND_OPINION(afterAccept)).toHaveLength(0);
    expect(SPOKEN(afterAccept)).toEqual(["Dropped. Paracetamol stays for fever."]);
  });

  it("exactly two assistant questions in the whole run: misheard, then dengue", () => {
    expect(snaps.flatMap(SECOND_OPINION)).toEqual([MISHEARD, DENGUE]);
    expect(snaps.flatMap(SPOKEN)).toEqual([
      MISHEARD,
      DENGUE,
      "Dropped. Paracetamol stays for fever.",
      "Prescription synced. Family instructions are ready in Hindi.",
    ]);
  });

  it("Advise CBC and Dengue NS1: both labs recorded", () => {
    expect(afterAdvise.labs.map((l) => l.name)).toEqual(
      expect.arrayContaining(["CBC", "Dengue NS1 Antigen"]),
    );
  });

  it("Done parchi: committed with no open critical findings", () => {
    expect(afterDone.stage).toBe("COMMITTED");
    expect(
      afterDone.findings.filter((f) => f.status === "open" && f.severity === "critical"),
    ).toHaveLength(0);
  });
});

describe("interpreter: the doctor's English questions are asks, never patient symptoms", () => {
  const { scenario, snaps } = playScenario("ramesh-stage");
  const idx = (t: string) => scenario.lines.findIndex((l) => l.text === t);

  it("'Any headache, or pain behind the eyes?' ticks the nudge but adds no symptom", () => {
    const i = idx("Any headache, or pain behind the eyes?");
    const before = snaps[i - 1]!;
    const after = snaps[i]!;
    expect(after.symptoms.map((x) => x.key)).toEqual(before.symptoms.map((x) => x.key));
    expect(after.nudges.find((n) => n.id === "dengue.retro_orbital")?.asked).toBe(true);
  });

  it("the Hindi translation rides on the line for display and never reaches the engine", () => {
    const line = snaps
      .at(-1)!
      .transcript.find((l) => l.text === "Any headache, or pain behind the eyes?");
    expect(line).toBeDefined();
    // The scenario player feeds text only; symptoms after the patient's answer come from the patient.
    const answer = snaps[idx("Haan sir, sir mein dard hai aur aankhon ke peeche bhi dard hai.")]!;
    expect(answer.symptoms.map((x) => x.key)).toEqual(
      expect.arrayContaining(["headache", "retro_orbital"]),
    );
  });
});
