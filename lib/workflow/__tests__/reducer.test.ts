import { describe, expect, it } from "vitest";
import { SCENARIOS } from "@/data/scenarios";
import { workflowReducer } from "../reducer";
import { createInitialState } from "../initial";
import type { WorkflowState } from "../types";

function run(id: string): { state: WorkflowState; now: number; trace: string[] } {
  const scenario = SCENARIOS.find((s) => s.id === id);
  if (!scenario) throw new Error(id);
  let state = workflowReducer(createInitialState(), {
    type: "SET_PATIENT",
    patch: scenario.patient,
  });
  let now = 1_000_000;
  const trace: string[] = [];
  for (const [i, l] of scenario.lines.entries()) {
    now += l.delayMs;
    const line = { id: `l${i}`, speaker: l.speaker, text: l.text, lang: l.lang, ts: now };
    state = l.noise
      ? workflowReducer(state, {
          type: "FILTERED",
          line: { ...line, filtered: "noise-gate", peakDb: l.noise.peakDb },
        })
      : workflowReducer(state, { type: "UTTERANCE", line, source: "simulator" });
    trace.push(state.stage);
  }
  return { state, now, trace };
}

describe("workflow reducer — scenarios", () => {
  it("fever: listens, dictates, auto-commits after 5s silence", () => {
    const { state, now } = run("fever-hinglish");
    expect(state.symptoms.some((s) => s.key === "fever" && !s.negated)).toBe(true);
    expect(state.differentials.length).toBeGreaterThan(0);
    expect(state.stage).toBe("COUNTDOWN");
    expect(state.rows).toHaveLength(2);
    expect(state.labs.length).toBe(2);
    expect(state.effects.some((e) => e.type === "chime")).toBe(true);
    const early = workflowReducer(state, { type: "TICK", now: now + 4000 });
    expect(early.stage).toBe("COUNTDOWN");
    const done = workflowReducer(state, { type: "TICK", now: now + 5001 });
    expect(done.stage).toBe("COMMITTED");
    expect(
      done.effects.some((e) => e.type === "speak" && e.text === "Parchi ready. Printing now."),
    ).toBe(true);
    expect(done.effects.some((e) => e.type === "print")).toBe(true);
  });

  it("gastric marathi: one-shot 'Prescription likho' dictation", () => {
    const { state } = run("gastric-marathi");
    expect(state.rows.map((r) => r.brand)).toEqual(
      expect.arrayContaining([expect.stringMatching(/Pan 40/)]),
    );
    expect(state.stage).toBe("COUNTDOWN");
    expect(state.detectedLangs).toContain("mr-IN");
  });

  it("noisy LASA: holds, resolves by voice, deletes line, commits on 'Done parchi'", () => {
    const { state, trace } = run("noisy-lasa");
    expect(state.filteredLog.length).toBe(3);
    expect(trace).toContain("SAFETY_HOLD");
    expect(state.stage).toBe("COMMITTED");
    expect(state.rows.every((r) => r.flags.length === 0)).toBe(true);
    expect(state.rows.map((r) => r.brand).join(" ")).toMatch(/Dolo 650/);
    expect(state.rows.map((r) => r.brand).join(" ")).not.toMatch(/Paracetamol 2000/);
  });

  it("cannot commit while a flag is open", () => {
    let s = workflowReducer(createInitialState(), { type: "START_CONSULT", now: 1 });
    s = workflowReducer(s, {
      type: "UTTERANCE",
      source: "text",
      line: {
        id: "a",
        speaker: "doctor",
        text: "Write parchi. Tab Paracetamol 2000 TDS for 3 days",
        lang: "en-IN",
        ts: 2,
      },
    });
    expect(s.stage).toBe("SAFETY_HOLD");
    const c = workflowReducer(s, { type: "CONFIRM", now: 3 });
    expect(c.stage).toBe("SAFETY_HOLD");
    const t = workflowReducer(c, { type: "TICK", now: 999_999 });
    expect(t.stage).toBe("SAFETY_HOLD");
  });
});

describe("patient context switch", () => {
  it("switching to a child mid-countdown freezes the ring with a paediatric hold", () => {
    const { state, now } = run("fever-hinglish");
    expect(state.stage).toBe("COUNTDOWN");
    const child = workflowReducer(state, {
      type: "SET_PATIENT",
      patch: { age: 6, sex: "F", weightKg: 20 },
      now: now + 1000,
    });
    expect(child.stage).toBe("SAFETY_HOLD");
    expect(
      child.rows.some((r) =>
        r.flags.some((f) => f.kind === "peds_unverified" || f.kind === "overdose"),
      ),
    ).toBe(true);
  });
});
