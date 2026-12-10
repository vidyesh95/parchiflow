import { describe, expect, it } from "vitest";
import { SCENARIOS } from "@/data/scenarios";
import { detectLang } from "@/lib/clinical/lang-detect";
import type { TranscriptLine } from "@/lib/clinical/types";
import { createInitialState } from "../initial";
import { workflowReducer } from "../reducer";
import type { WorkflowState } from "../types";

/**
 * Plays the "ramesh-stage" pitch script through the real reducer, mirroring
 * ParchiCockpit's onStart (NEW_PATIENT + SET_PATIENT) and useVoiceWorkflow's
 * ingest (UTTERANCE, lang detected from the text). Delays are ignored.
 */
function playStage(): WorkflowState[] {
  const scenario = SCENARIOS.find((s) => s.id === "ramesh-stage");
  if (!scenario) throw new Error("ramesh-stage scenario missing");

  const { lang: _scenarioLang, ...patient } = scenario.patient;
  let now = 1_000_000;
  let state = workflowReducer(createInitialState(), { type: "NEW_PATIENT", now });
  state = workflowReducer(state, { type: "SET_PATIENT", patch: { weightKg: undefined, ...patient } });

  const snaps: WorkflowState[] = [];
  scenario.lines.forEach((l, i) => {
    if (l.noise) throw new Error("ramesh-stage has no noise lines");
    now += l.delayMs;
    const line: TranscriptLine = {
      id: `ramesh${i}`,
      speaker: l.speaker,
      text: l.text,
      lang: detectLang(l.text).lang,
      ts: now,
    };
    state = workflowReducer(state, { type: "UTTERANCE", line, source: "simulator" });
    snaps.push(state);
  });
  return snaps;
}

const SECOND_OPINION = (s: WorkflowState): string[] =>
  s.effects.flatMap((e) => (e.type === "speak" && e.text.startsWith("Doctor, ") && e.text.endsWith("?") ? [e.text] : []));

const isIbuprofen = (r: { brand: string; generic: string | null }): boolean =>
  /brufen|ibuprofen/i.test(`${r.brand} ${r.generic ?? ""}`);

describe("ramesh-stage pitch script through the reducer", () => {
  const snaps = playStage();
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

  it("Accept: Ibuprofen row deleted, finding accepted, out of SAFETY_HOLD, prompt not repeated", () => {
    expect(afterAccept.rows.some(isIbuprofen)).toBe(false);
    expect(afterAccept.rows.some((r) => /dolo 650/i.test(r.brand))).toBe(true);
    expect(afterAccept.findings.find((f) => f.ruleId === "dengue-nsaid")?.status).toBe("accepted");
    expect(afterAccept.stage).not.toBe("SAFETY_HOLD");
    expect(SECOND_OPINION(afterAccept)).toHaveLength(1);
  });

  it("Advise CBC and Dengue NS1: both labs recorded", () => {
    expect(afterAdvise.labs.map((l) => l.name)).toEqual(expect.arrayContaining(["CBC", "Dengue NS1 Antigen"]));
  });

  it("Done parchi: committed with no open critical findings", () => {
    expect(afterDone.stage).toBe("COMMITTED");
    expect(afterDone.findings.filter((f) => f.status === "open" && f.severity === "critical")).toHaveLength(0);
  });
});
