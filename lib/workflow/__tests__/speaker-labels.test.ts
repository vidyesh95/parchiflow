import { describe, expect, it } from "vitest";
import { detectSpeaker } from "@/lib/clinical/lexicon";
import type { LlmAnalysis } from "@/lib/clinical/schemas";
import type { LangCode, TranscriptLine } from "@/lib/clinical/types";
import { createInitialState } from "../initial";
import { workflowReducer as reduce } from "../reducer";
import type { InputSource, WorkflowState } from "../types";

const TABLE: [string, "doctor" | "patient"][] = [
  ["Do you have fever", "doctor"],
  ["I have fever since three days", "patient"],
  ["since when do you have fever", "doctor"],
  ["how many days has it been", "doctor"],
  ["any other problem", "doctor"],
  ["open your mouth", "doctor"],
  ["lie down on the bed let me check", "doctor"],
  ["take this tablet twice a day", "doctor"],
  ["I'm taking paracetamol", "patient"],
  ["my stomach hurts", "patient"],
  ["I've had it since yesterday", "patient"],
  ["maine dolo li thi", "patient"],
  ["maine kal khana khaya", "patient"],
  ["aapne kya khaya", "doctor"],
  ["mi goli ghetli", "patient"],
  ["kab se bukhar hai kya", "doctor"],
  ["mujhe teen din se bukhar hai", "patient"],
];

describe("detectSpeaker: live-mic phrases", () => {
  it.each(TABLE)("%s -> %s", (text, who) => {
    expect(detectSpeaker(text)).toBe(who);
  });

  it("matches 'my' as a whole word only", () => {
    expect(detectSpeaker("any my")).toBe("patient");
    expect(detectSpeaker("any mycin")).toBe("doctor");
  });
});

const analysis = (speaker: "doctor" | "patient", symptoms: LlmAnalysis["symptoms"] = []) =>
  ({
    speaker,
    gloss: null,
    symptoms,
    askedKeys: [],
    diagnosis: null,
    rxRows: [],
    labs: [],
  }) satisfies LlmAnalysis;

let n = 0;
function say(
  s: WorkflowState,
  text: string,
  o: {
    source?: InputSource;
    speaker?: TranscriptLine["speaker"];
    fixed?: boolean;
    lang?: LangCode;
  } = {},
): { state: WorkflowState; id: string } {
  n += 1;
  const id = `t${n}`;
  const state = reduce(s, {
    type: "UTTERANCE",
    line: {
      id,
      speaker: o.speaker ?? "doctor",
      text,
      lang: o.lang ?? "en-IN",
      ts: 1000 + n * 10,
    },
    source: o.source ?? "mic",
    ...(o.fixed ? { speakerFixed: true } : {}),
  });
  return { state, id };
}
const started = () => reduce(createInitialState(), { type: "START_CONSULT", now: 1 });
const lineOf = (s: WorkflowState, id: string) => s.transcript.find((l) => l.id === id)!;

describe("live lines carry speakerBy and the analyze effect carries the line id", () => {
  it("rule-labels a live mic line and tags the analyze effect with its id", () => {
    const { state, id } = say(started(), "mujhe bukhar hai");
    expect(lineOf(state, id)).toMatchObject({ speaker: "patient", speakerBy: "rule" });
    const fx = state.effects.find((e) => e.type === "analyze");
    expect(fx).toMatchObject({ type: "analyze", lineId: id });
  });

  it("leaves simulator and speakerFixed lines unmarked", () => {
    const sim = say(started(), "mujhe bukhar hai", { source: "simulator", speaker: "patient" });
    expect(lineOf(sim.state, sim.id).speakerBy).toBeUndefined();
    const fixed = say(started(), "do you have fever", { fixed: true, speaker: "patient" });
    expect(lineOf(fixed.state, fixed.id)).toMatchObject({ speaker: "patient" });
    expect(lineOf(fixed.state, fixed.id).speakerBy).toBeUndefined();
  });
});

describe("APPLY_LLM re-stamps the analysed line", () => {
  it("Gemini overrides the rule label and marks the line", () => {
    const { state, id } = say(started(), "tez bukhar", { lang: "hi-IN" });
    const before = lineOf(state, id).speaker;
    const flipped = before === "doctor" ? "patient" : "doctor";
    const next = reduce(state, {
      type: "APPLY_LLM",
      analysis: analysis(flipped),
      mode: "conversation",
      now: 5000,
      lineId: id,
    });
    expect(lineOf(next, id)).toMatchObject({ speaker: flipped, speakerBy: "gemini" });
  });

  it("flip to doctor drops the symptom the local pass took from that line", () => {
    const { state, id } = say(started(), "mujhe bukhar hai");
    expect(state.symptoms.map((s) => s.key)).toContain("fever");
    const next = reduce(state, {
      type: "APPLY_LLM",
      analysis: analysis("doctor"),
      mode: "conversation",
      now: 5000,
      lineId: id,
    });
    expect(lineOf(next, id)).toMatchObject({ speaker: "doctor", speakerBy: "gemini" });
    expect(next.symptoms.map((s) => s.key)).not.toContain("fever");
  });

  it("keeps a symptom a different patient line also reported", () => {
    const a = say(started(), "mujhe bukhar hai");
    const b = say(a.state, "bukhar hai mujhe");
    const next = reduce(b.state, {
      type: "APPLY_LLM",
      analysis: analysis("doctor"),
      mode: "conversation",
      now: 5000,
      lineId: a.id,
    });
    expect(lineOf(next, a.id).speaker).toBe("doctor");
    expect(next.symptoms.map((s) => s.key)).toContain("fever");
  });

  it("never touches simulator / speakerFixed lines", () => {
    const sim = say(started(), "mujhe bukhar hai", { source: "simulator", speaker: "patient" });
    const next = reduce(sim.state, {
      type: "APPLY_LLM",
      analysis: analysis("doctor"),
      mode: "conversation",
      now: 5000,
      lineId: sim.id,
    });
    expect(lineOf(next, sim.id)).toMatchObject({ speaker: "patient" });
    expect(lineOf(next, sim.id).speakerBy).toBeUndefined();
    expect(next.symptoms.map((s) => s.key)).toContain("fever");
  });

  it("without a lineId the transcript is unchanged", () => {
    const { state } = say(started(), "mujhe bukhar hai");
    const next = reduce(state, {
      type: "APPLY_LLM",
      analysis: analysis("doctor"),
      mode: "conversation",
      now: 5000,
    });
    expect(next.transcript).toEqual(state.transcript);
    expect(next.geminiUses).toBe(state.geminiUses + 1);
  });

  it("an unknown lineId is ignored", () => {
    const { state } = say(started(), "mujhe bukhar hai");
    const next = reduce(state, {
      type: "APPLY_LLM",
      analysis: analysis("doctor"),
      mode: "conversation",
      now: 5000,
      lineId: "nope",
    });
    expect(next.transcript).toEqual(state.transcript);
  });
});

describe("RELABEL_LINE", () => {
  it("patient -> doctor drops its symptoms and stamps doctor-tap", () => {
    const { state, id } = say(started(), "mujhe bukhar hai");
    const next = reduce(state, { type: "RELABEL_LINE", id, speaker: "doctor" });
    expect(lineOf(next, id)).toMatchObject({ speaker: "doctor", speakerBy: "doctor-tap" });
    expect(next.symptoms.map((s) => s.key)).not.toContain("fever");
  });

  it("doctor -> patient adds the line's symptoms", () => {
    const { state, id } = say(started(), "do you have fever");
    expect(lineOf(state, id).speaker).toBe("doctor");
    expect(state.symptoms).toHaveLength(0);
    const next = reduce(state, { type: "RELABEL_LINE", id, speaker: "patient" });
    expect(lineOf(next, id)).toMatchObject({ speaker: "patient", speakerBy: "doctor-tap" });
    expect(next.symptoms.map((s) => s.key)).toContain("fever");
  });

  it("a tapped line is final: Gemini no longer re-stamps it", () => {
    const { state, id } = say(started(), "mujhe bukhar hai");
    const tapped = reduce(state, { type: "RELABEL_LINE", id, speaker: "doctor" });
    const next = reduce(tapped, {
      type: "APPLY_LLM",
      analysis: analysis("patient"),
      mode: "conversation",
      now: 5000,
      lineId: id,
    });
    expect(lineOf(next, id).speaker).toBe("doctor");
  });

  it("ignores unknown ids, filtered and system lines", () => {
    const { state } = say(started(), "mujhe bukhar hai");
    expect(reduce(state, { type: "RELABEL_LINE", id: "zzz", speaker: "doctor" })).toBe(state);
    const sys: WorkflowState = {
      ...state,
      transcript: [
        ...state.transcript,
        { id: "s1", speaker: "system", text: "x", lang: "en-IN", ts: 1 },
        { id: "f1", speaker: "doctor", text: "x", lang: "en-IN", ts: 2, filtered: "noise-gate" },
      ],
    };
    expect(reduce(sys, { type: "RELABEL_LINE", id: "s1", speaker: "doctor" })).toBe(sys);
    expect(reduce(sys, { type: "RELABEL_LINE", id: "f1", speaker: "patient" })).toBe(sys);
  });
});

const committed = (): WorkflowState => ({ ...started(), stage: "COMMITTED" });

describe("COMMITTED lines", () => {
  it("are labelled by content, as a rule label", () => {
    const p = say(committed(), "mujhe bukhar hai");
    expect(lineOf(p.state, p.id)).toMatchObject({ speaker: "patient", speakerBy: "rule" });
    const d = say(committed(), "do you have fever");
    expect(lineOf(d.state, d.id)).toMatchObject({ speaker: "doctor", speakerBy: "rule" });
    expect(d.state.stage).toBe("COMMITTED");
    expect(d.state.symptoms).toHaveLength(0);
  });

  it("keep the given speaker for simulator and speakerFixed lines", () => {
    const s = say(committed(), "do you have fever", { source: "simulator", speaker: "patient" });
    expect(lineOf(s.state, s.id)).toMatchObject({ speaker: "patient" });
    const f = say(committed(), "do you have fever", { fixed: true, speaker: "patient" });
    expect(lineOf(f.state, f.id)).toMatchObject({ speaker: "patient" });
  });
});
