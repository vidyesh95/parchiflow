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

const say = (
  state: WorkflowState,
  i: number,
  speaker: "doctor" | "patient",
  lang: "en-IN" | "hi-IN" | "mr-IN",
  text: string,
) =>
  workflowReducer(state, {
    type: "UTTERANCE",
    source: "simulator",
    line: { id: `x${i}`, speaker, text, lang, ts: 1000 + i },
  });
const started = () => workflowReducer(createInitialState(), { type: "START_CONSULT", now: 1 });

describe("patient language auto-detection lock", () => {
  it("starts unlocked, English, auto", () => {
    const s = createInitialState();
    expect(s.patient.lang).toBe("en-IN");
    expect(s.patientLangSource).toBe("auto");
    expect(s.patientLangLocked).toBe(false);
  });

  it("locks to the first non-English line; later lines never change it", () => {
    let s = started();
    s = say(s, 1, "doctor", "en-IN", "What is the problem?");
    expect(s.patientLangLocked).toBe(false);
    expect(s.patient.lang).toBe("en-IN");
    s = say(s, 2, "patient", "mr-IN", "Doctor mala tap aahe");
    expect(s.patient.lang).toBe("mr-IN");
    expect(s.patientLangLocked).toBe(true);
    s = say(s, 3, "doctor", "en-IN", "Any vomiting?");
    s = say(s, 4, "patient", "hi-IN", "mujhe bukhar hai");
    expect(s.patient.lang).toBe("mr-IN");
  });

  it("a non-English doctor line locks too when no patient line came first", () => {
    let s = started();
    s = say(s, 1, "doctor", "hi-IN", "Aap ko kya takleef hai?");
    expect(s.patient.lang).toBe("hi-IN");
    expect(s.patientLangLocked).toBe(true);
  });

  it("an English-only consult leaves the patient at en-IN, unlocked", () => {
    let s = started();
    s = say(s, 1, "patient", "en-IN", "I have fever for three days");
    s = say(s, 2, "doctor", "en-IN", "Write parchi. Tab Dolo 650 TDS for 3 days");
    expect(s.patient.lang).toBe("en-IN");
    expect(s.patientLangLocked).toBe(false);
  });

  it("does not lock from dictation-stage lines", () => {
    let s = started();
    s = say(s, 1, "doctor", "en-IN", "Write parchi");
    expect(s.stage).toBe("DICTATING");
    s = say(s, 2, "doctor", "hi-IN", "Tab Dolo 650 TDS mujhe hai");
    expect(s.patientLangLocked).toBe(false);
    expect(s.patient.lang).toBe("en-IN");
  });

  it("NEW_PATIENT resets the lock and returns to auto/English", () => {
    let s = started();
    s = say(s, 1, "patient", "mr-IN", "Doctor mala tap aahe");
    s = workflowReducer(s, { type: "SET_LANG_MODE", mode: "manual", lang: "hi-IN" });
    const n = workflowReducer(s, { type: "NEW_PATIENT", now: 5000 });
    expect(n.patientLangLocked).toBe(false);
    expect(n.patientLangSource).toBe("auto");
    expect(n.patient.lang).toBe("en-IN");
  });

  it("manual override wins over detection and over a later auto line", () => {
    let s = started();
    s = say(s, 1, "patient", "mr-IN", "Doctor mala tap aahe");
    s = workflowReducer(s, { type: "SET_LANG_MODE", mode: "manual", lang: "hi-IN" });
    expect(s.patient.lang).toBe("hi-IN");
    expect(s.patientLangSource).toBe("manual");
    s = say(s, 2, "patient", "mr-IN", "Mala tras hoto");
    expect(s.patient.lang).toBe("hi-IN");
    // back to auto re-derives from the first non-English line already spoken
    s = workflowReducer(s, { type: "SET_LANG_MODE", mode: "auto" });
    expect(s.patientLangSource).toBe("auto");
    expect(s.patient.lang).toBe("mr-IN");
    expect(s.patientLangLocked).toBe(true);
  });

  it("manual override before any speech sticks across the consult", () => {
    let s = workflowReducer(createInitialState(), {
      type: "SET_LANG_MODE",
      mode: "manual",
      lang: "mr-IN",
    });
    s = workflowReducer(s, { type: "START_CONSULT", now: 1 });
    s = say(s, 1, "patient", "hi-IN", "mujhe bukhar hai");
    expect(s.patient.lang).toBe("mr-IN");
  });

  it("scenario runs lock to each scenario's patient language", () => {
    expect(run("fever-hinglish").state.patient.lang).toBe("hi-IN");
    expect(run("gastric-marathi").state.patient.lang).toBe("mr-IN");
    expect(run("noisy-lasa").state.patient.lang).toBe("hi-IN");
  });
});

describe("implicit write parchi", () => {
  it("enters dictation when the doctor starts with a prescription line", async () => {
    const { workflowReducer: r } = await import("@/lib/workflow/reducer");
    const { createInitialState: init } = await import("@/lib/workflow/initial");
    let s = r(init(), { type: "START_CONSULT", now: 1 });
    const speak = (text: string, ts: number) =>
      (s = r(s, { type: "UTTERANCE", source: "mic", line: { id: `l${ts}`, speaker: "doctor", text, lang: "en-IN", ts } }));
    speak("Do you have fever any flame or breathing difficulty", 10);
    expect(s.stage).toBe("LISTENING");
    speak("Diagnosis acute bronchitis with lumbar muscle strain", 20);
    expect(s.stage).not.toBe("LISTENING");
    expect(s.diagnosis?.toLowerCase()).toContain("bronchitis");
    speak("Tab zero doll P BD for five days after food", 30);
    expect(s.rows.some((row) => row.brand.startsWith("Zerodol"))).toBe(true);
  });

  it("does not trigger on ordinary conversation", async () => {
    const { workflowReducer: r } = await import("@/lib/workflow/reducer");
    const { createInitialState: init } = await import("@/lib/workflow/initial");
    let s = r(init(), { type: "START_CONSULT", now: 1 });
    s = r(s, { type: "UTTERANCE", source: "mic", line: { id: "a", speaker: "patient", text: "I took a tablet yesterday for fever", lang: "en-IN", ts: 5 } });
    expect(s.stage).toBe("LISTENING");
  });
});
