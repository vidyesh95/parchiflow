import { describe, expect, it } from "vitest";
import type { WorkflowState } from "../types";
import { playScenario } from "./scenario-player";

// Plays the "ramesh-stage" pitch script through the real reducer (see scenario-player.ts): the
// answer window opens when the spoken question ends, then "Haan, hata do." is the doctor's yes.

const SECOND_OPINION = (s: WorkflowState): string[] =>
  s.effects.flatMap((e) => (e.type === "speak" && e.text.startsWith("Doctor, ") && e.text.endsWith("?") ? [e.text] : []));

const isIbuprofen = (r: { brand: string; generic: string | null }): boolean =>
  /brufen|ibuprofen/i.test(`${r.brand} ${r.generic ?? ""}`);

describe("ramesh-stage pitch script through the reducer", () => {
  const { snaps } = playScenario("ramesh-stage");
  // Index = line number in data/scenarios.ts ramesh-stage.lines (0-based).
  const afterSymptoms = snaps[3]!;
  const afterDictation = snaps[5]!;
  const afterAccept = snaps[6]!;
  const afterAdvise = snaps[7]!;
  const afterDone = snaps[8]!;

  it("line 4: dengue differential is raised from the symptoms", () => {
    expect(afterSymptoms.differentials.some((d) => d.id === "dengue")).toBe(true);
  });

  it("dictation: Ibuprofen + Dolo 650 rows, open critical dengue-nsaid, SAFETY_HOLD, one Second opinion speak", () => {
    expect(afterDictation.rows.some(isIbuprofen)).toBe(true);
    expect(afterDictation.rows.some((r) => /dolo 650/i.test(r.brand))).toBe(true);
    const open = afterDictation.findings.filter((f) => f.status === "open" && f.severity === "critical");
    expect(open.map((f) => f.ruleId)).toEqual(["dengue-nsaid"]);
    expect(afterDictation.stage).toBe("SAFETY_HOLD");
    expect(SECOND_OPINION(afterDictation)).toHaveLength(1);
  });

  it("Haan, hata do.: Ibuprofen row deleted, finding accepted, out of SAFETY_HOLD, prompt not repeated, assistant acknowledges", () => {
    expect(afterAccept.rows.some(isIbuprofen)).toBe(false);
    expect(afterAccept.rows.some((r) => /dolo 650/i.test(r.brand))).toBe(true);
    expect(afterAccept.findings.find((f) => f.ruleId === "dengue-nsaid")?.status).toBe("accepted");
    expect(afterAccept.stage).not.toBe("SAFETY_HOLD");
    expect(SECOND_OPINION(afterAccept)).toHaveLength(0);
    expect(afterAccept.effects.flatMap((e) => (e.type === "speak" ? [e.text] : []))).toEqual([
      "Dropped. Paracetamol stays for fever.",
    ]);
  });

  it("Advise CBC and Dengue NS1: both labs recorded", () => {
    expect(afterAdvise.labs.map((l) => l.name)).toEqual(expect.arrayContaining(["CBC", "Dengue NS1 Antigen"]));
  });

  it("Done parchi: committed with no open critical findings", () => {
    expect(afterDone.stage).toBe("COMMITTED");
    expect(afterDone.findings.filter((f) => f.status === "open" && f.severity === "critical")).toHaveLength(0);
  });
});
