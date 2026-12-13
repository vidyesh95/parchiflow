import { describe, expect, it } from "vitest";
import { SCENARIOS } from "@/data/scenarios";
import { REVIEW_PROMPT, workflowReducer } from "../reducer";
import { createInitialState } from "../initial";
import type { WorkflowState } from "../types";

/** Plays a scenario; `stopBefore` halts at the first line starting with that text. */
function run(
  id: string,
  stopBefore?: string,
): { state: WorkflowState; now: number; trace: string[] } {
  const scenario = SCENARIOS.find((s) => s.id === id);
  if (!scenario) throw new Error(id);
  let state = workflowReducer(createInitialState(), {
    type: "SET_PATIENT",
    patch: scenario.patient,
  });
  let now = 1_000_000;
  const trace: string[] = [];
  for (const [i, l] of scenario.lines.entries()) {
    if (stopBefore && l.text.startsWith(stopBefore)) break;
    now += l.delayMs;
    // The audio side opens the answer window once the spoken question ends.
    if (state.askedEffectId && state.answerOpenAt === null) {
      state = workflowReducer(state, {
        type: "ANSWER_WINDOW_OPEN",
        effectId: state.askedEffectId,
        now,
      });
    }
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
  it("fever: listens, dictates, asks for review after 10s silence; Done parchi syncs", () => {
    const { state, now } = run("fever-hinglish", "Done parchi");
    expect(state.symptoms.some((s) => s.key === "fever" && !s.negated)).toBe(true);
    expect(state.differentials.length).toBeGreaterThan(0);
    expect(state.stage).toBe("COUNTDOWN");
    expect(state.rows).toHaveLength(2);
    expect(state.labs.length).toBe(2);
    expect(state.effects.some((e) => e.type === "chime")).toBe(true);
    const early = workflowReducer(state, { type: "TICK", now: now + 9000 });
    expect(early.stage).toBe("COUNTDOWN");
    const review = workflowReducer(state, { type: "TICK", now: now + 10_001 });
    expect(review.stage).toBe("REVIEW");
    expect(review.effects.some((e) => e.type === "print")).toBe(false);
    expect(review.effects.some((e) => e.type === "speak" && e.text === REVIEW_PROMPT)).toBe(true);

    const full = run("fever-hinglish");
    expect(full.state.stage).toBe("COMMITTED");
    expect(
      full.state.effects.some(
        (e) =>
          e.type === "speak" &&
          e.text === "Prescription synced. Family instructions are ready in Hindi.",
      ),
    ).toBe(true);
    expect(full.state.effects.some((e) => e.type === "print")).toBe(true);
  });

  it("every scenario ends Synced on Done parchi", () => {
    for (const sc of SCENARIOS) {
      const before = run(sc.id, "Done parchi");
      expect(["COUNTDOWN", "REVIEW"]).toContain(before.state.stage);
      const { state } = run(sc.id);
      expect(state.stage).toBe("COMMITTED");
      expect(sc.lines[sc.lines.length - 1]!.text).toBe("Done parchi");
    }
  });

  it("gastric marathi: one-shot 'Prescription likho' dictation", () => {
    const { state } = run("gastric-marathi", "Done parchi");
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
    const { state, now } = run("fever-hinglish", "Done parchi");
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
      (s = r(s, {
        type: "UTTERANCE",
        source: "mic",
        line: { id: `l${ts}`, speaker: "doctor", text, lang: "en-IN", ts },
      }));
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
    s = r(s, {
      type: "UTTERANCE",
      source: "mic",
      line: {
        id: "a",
        speaker: "patient",
        text: "I took a tablet yesterday for fever",
        lang: "en-IN",
        ts: 5,
      },
    });
    expect(s.stage).toBe("LISTENING");
  });
});

const speakText = (state: WorkflowState, text: string, ts: number) =>
  workflowReducer(state, {
    type: "UTTERANCE",
    source: "text",
    line: { id: `r${ts}`, speaker: "doctor", text, lang: "en-IN", ts },
  });
const reviewPrompts = (state: WorkflowState) =>
  state.effects.filter((e) => e.type === "speak" && e.text === REVIEW_PROMPT).length;
const ack = (state: WorkflowState) =>
  workflowReducer(state, { type: "ACK_EFFECTS", ids: state.effects.map((e) => e.id) });

/** Two clean lines dictated, ring running. */
function counting() {
  let s = workflowReducer(createInitialState(), { type: "START_CONSULT", now: 1 });
  s = speakText(s, "Write parchi. Tab Dolo 650 TDS for 5 days. Cap Pan-D 40 OD for 5 days", 1000);
  expect(s.stage).toBe("COUNTDOWN");
  expect(s.rows).toHaveLength(2);
  return { s: ack(s), deadline: s.countdownDeadline! };
}
function inReview() {
  const { s, deadline } = counting();
  const r = workflowReducer(s, { type: "TICK", now: deadline + 1 });
  expect(r.stage).toBe("REVIEW");
  return ack(r);
}

describe("confirm before sync (REVIEW)", () => {
  it("TICK expiry goes to REVIEW, not COMMITTED, and prompts once", () => {
    const { s, deadline } = counting();
    const r = workflowReducer(s, { type: "TICK", now: deadline + 1 });
    expect(r.stage).toBe("REVIEW");
    expect(r.committedAt).toBeNull();
    expect(r.effects.some((e) => e.type === "print")).toBe(false);
    expect(reviewPrompts(r)).toBe(1);
    expect(r.effects.some((e) => e.type === "chime")).toBe(true);
    // Further ticks do not re-prompt or commit.
    const again = workflowReducer(r, { type: "TICK", now: deadline + 60_000 });
    expect(again.stage).toBe("REVIEW");
    expect(reviewPrompts(again)).toBe(1);
  });

  it("'Done parchi' with no open flags syncs immediately (no review)", () => {
    const { s } = counting();
    const r = speakText(s, "Done parchi", 2000);
    expect(r.stage).toBe("COMMITTED");
    expect(reviewPrompts(r)).toBe(0);
    expect(r.effects.some((e) => e.type === "print")).toBe(true);
  });

  it("'Confirm' / 'haan confirm' / 'Done parchi' in REVIEW commit", () => {
    for (const phrase of ["Confirm", "haan confirm", "Done parchi"]) {
      const c = speakText(inReview(), phrase, 9000);
      expect(c.stage).toBe("COMMITTED");
      expect(c.effects.some((e) => e.type === "print")).toBe(true);
    }
  });

  it("CONFIRM action commits from REVIEW and directly from COUNTDOWN", () => {
    expect(workflowReducer(inReview(), { type: "CONFIRM", now: 9000 }).stage).toBe("COMMITTED");
    expect(workflowReducer(counting().s, { type: "CONFIRM", now: 2000 }).stage).toBe("COMMITTED");
  });

  it("deleting a line in REVIEW stays in REVIEW", () => {
    const viaVoice = speakText(inReview(), "Line 1 hatao", 9000);
    expect(viaVoice.stage).toBe("REVIEW");
    expect(viaVoice.rows).toHaveLength(1);
    expect(viaVoice.countdownDeadline).toBeNull();
    const viaTap = workflowReducer(inReview(), { type: "DELETE_LINE", line: 2, now: 9000 });
    expect(viaTap.stage).toBe("REVIEW");
    expect(viaTap.rows).toHaveLength(1);
  });

  it("deleting every row in REVIEW falls back to DICTATING", () => {
    let s = speakText(inReview(), "Line 1 hatao", 9000);
    s = speakText(s, "Line 1 hatao", 9001);
    expect(s.rows).toHaveLength(0);
    expect(s.stage).toBe("DICTATING");
  });

  it("a new Rx line in REVIEW restarts the countdown, then reaches REVIEW again", () => {
    const r = inReview();
    const t = speakText(r, "Tab Levocet 5 HS for 5 days", 9000);
    expect(t.stage).toBe("COUNTDOWN");
    expect(t.rows).toHaveLength(3);
    const again = workflowReducer(t, { type: "TICK", now: t.countdownDeadline! + 1 });
    expect(again.stage).toBe("REVIEW");
    expect(reviewPrompts(again)).toBe(1);
    const added = speakText(inReview(), "Add Tab Cetzine 10 HS for 5 days", 9100);
    expect(added.stage).toBe("COUNTDOWN");
  });

  it("chatter that adds nothing does not leave REVIEW", () => {
    const r = speakText(inReview(), "okay wait a moment please", 9000);
    expect(r.stage).toBe("REVIEW");
    expect(reviewPrompts(r)).toBe(0);
  });

  it("an open flag blocks Confirm (voice and button) and Done parchi", () => {
    let s = workflowReducer(createInitialState(), { type: "START_CONSULT", now: 1 });
    s = speakText(s, "Write parchi. Tab Paracetamol 2000 TDS for 3 days", 1000);
    expect(s.stage).toBe("SAFETY_HOLD");
    for (const phrase of ["Confirm", "Done parchi"]) {
      expect(speakText(s, phrase, 2000).stage).toBe("SAFETY_HOLD");
    }
    expect(workflowReducer(s, { type: "CONFIRM", now: 2000 }).stage).toBe("SAFETY_HOLD");
    expect(workflowReducer(s, { type: "TICK", now: 999_999 }).stage).toBe("SAFETY_HOLD");
  });

  it("resolving the last flag restarts the countdown (then REVIEW), not a commit", () => {
    let s = workflowReducer(createInitialState(), { type: "START_CONSULT", now: 1 });
    s = speakText(s, "Write parchi. Tab Paracetamol 2000 TDS for 3 days", 1000);
    const flag = s.rows[0]!.flags[0]!;
    const keep = flag.options.findIndex((o) => o.action === "keep");
    expect(keep).toBeGreaterThanOrEqual(0);
    const r = workflowReducer(s, {
      type: "RESOLVE_FLAG",
      flagId: flag.id,
      optionIndex: keep,
      now: 3000,
    });
    expect(r.stage).toBe("COUNTDOWN");
    const t = workflowReducer(r, { type: "TICK", now: r.countdownDeadline! + 1 });
    expect(t.stage).toBe("REVIEW");
  });
});
