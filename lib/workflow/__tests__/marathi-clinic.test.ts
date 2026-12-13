import { describe, expect, it } from "vitest";
import { openFlags, playScenario, spokenTexts } from "./scenario-player";

const LASA_QUESTION = "Doctor, did you mean Azithromycin 500mg or Erythromycin?";

describe("marathi-clinic demo through the reducer", () => {
  const { scenario, snaps } = playScenario("marathi-clinic");
  const at = (pred: (l: (typeof scenario.lines)[number]) => boolean) =>
    snaps[scenario.lines.findIndex(pred)]!;
  const afterDictation = at((l) => l.text.startsWith("Diagnosis"));
  const afterAnswer = at((l) => l.text === "Azithromycin.");
  const afterDone = at((l) => l.text === "Done parchi");

  it("has two crowd-chatter noise lines below the gate", () => {
    const noise = scenario.lines.filter((l) => l.noise);
    expect(noise).toHaveLength(2);
    for (const l of noise) expect(l.noise!.peakDb).toBeLessThan(-60);
  });

  it("noise lines are filtered out of the transcript and logged", () => {
    expect(afterDone.filteredLog).toHaveLength(2);
    expect(afterDone.transcript.some((l) => /crowd chatter/i.test(l.text))).toBe(false);
    expect(afterDone.transcript.filter((l) => l.speaker === "patient")).toHaveLength(2);
  });

  it("Marathi symptoms are understood", () => {
    expect(afterDone.transcript.some((l) => l.lang === "mr-IN" || l.gloss)).toBe(true);
    expect(afterDone.symptoms.map((s) => s.key)).toEqual(
      expect.arrayContaining(["fever", "cough"]),
    );
  });

  it("dictation: Azithromycin row with a LASA flag, the question is asked, SAFETY_HOLD", () => {
    expect(afterDictation.rows).toHaveLength(1);
    expect(afterDictation.rows[0]!.flags.map((f) => f.kind)).toEqual(["lasa"]);
    expect(afterDictation.stage).toBe("SAFETY_HOLD");
    expect(spokenTexts(afterDictation).filter((x) => x.endsWith("?"))).toEqual([LASA_QUESTION]);
  });

  it("no low_confidence flag at any point; exactly one assistant question (the LASA one)", () => {
    for (const snap of snaps) {
      expect(snap.rows.flatMap((r) => r.flags).filter((f) => f.kind === "low_confidence")).toEqual(
        [],
      );
    }
    const asked = snaps
      .flatMap((s) => spokenTexts(s))
      .filter((x) => x.startsWith("Doctor, ") && x.endsWith("?"));
    expect(asked).toEqual([LASA_QUESTION]);
  });

  it("patient is 68 and that raises no finding (age-independent stewardship note aside) or flag beyond the LASA look-alike", () => {
    expect(scenario.patient).toMatchObject({ name: "Sunita Patil", age: 68, sex: "F" });
    for (const snap of snaps) {
      expect(snap.findings.filter((f) => f.status === "open").map((f) => f.ruleId)).toSatisfy(
        (ids: string[]) => ids.every((id) => id === "urti-antibiotic"),
      );
    }
    expect(afterDictation.rows.flatMap((r) => r.flags.map((f) => f.kind))).toEqual(["lasa"]);
  });

  it("'Azithromycin.' resolves the LASA flag, leaves SAFETY_HOLD", () => {
    expect(openFlags(afterAnswer)).toEqual([]);
    expect(afterAnswer.rows).toHaveLength(1);
    expect(afterAnswer.rows[0]!.brand).toMatch(/azith/i);
    expect(afterAnswer.stage).not.toBe("SAFETY_HOLD");
  });

  it("Done parchi commits", () => {
    expect(afterDone.stage).toBe("COMMITTED");
  });
});
