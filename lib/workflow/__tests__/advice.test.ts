import { describe, expect, it } from "vitest";
import { detectLang } from "@/lib/clinical/lang-detect";
import type { LlmAnalysis } from "@/lib/clinical/schemas";
import { createInitialState } from "../initial";
import { workflowReducer } from "../reducer";
import type { InputSource, WorkflowState } from "../types";

let n = 0;
function say(state: WorkflowState, text: string, source: InputSource = "mic"): WorkflowState {
  n += 1;
  const line = {
    id: `adv-line-${n}`,
    speaker: "doctor" as const,
    text,
    lang: detectLang(text).lang,
    ts: 1_000_000 + n * 1000,
  };
  return workflowReducer(state, { type: "UTTERANCE", line, source });
}
const texts = (s: WorkflowState) => s.advice.map((a) => a.text);
const dictating = () => {
  let s = workflowReducer(createInitialState(), { type: "NEW_PATIENT", now: 1_000_000 });
  s = say(s, "write parchi");
  return say(s, "Tab Dolo 650 TDS for 3 days");
};
const llm = (advice: { spoken: string; en: string }[]): LlmAnalysis => ({
  speaker: "doctor",
  gloss: null,
  symptoms: [],
  askedKeys: [],
  diagnosis: null,
  rxRows: [],
  labs: [],
  advice,
});

describe("advice in dictation", () => {
  it("an advice-only line is added and counts as a change", () => {
    const base = dictating();
    const s = say(base, "Paani zyada piyo aur aaram karo");
    expect(texts(s)).toEqual(["Paani zyada piyo", "Aaram karo"]);
    expect(s.advice.every((a) => a.source === "voice" && a.lineId)).toBe(true);
    expect(s.rows).toHaveLength(1);
    // like a lab-only line: the analyzer is asked for the line and the stage is re-settled
    expect(s.effects.some((e) => e.type === "analyze" && e.mode === "dictation")).toBe(true);
    expect(s.stage).toBe("COUNTDOWN");
  });

  it("a mixed line keeps the row", () => {
    const s = say(dictating(), "Tab Azithromycin 500 OD for 3 days. Avoid oily food.");
    expect(s.rows).toHaveLength(2);
    expect(texts(s)).toEqual(["Avoid oily food"]);
  });

  it("works for Devanagari from speech-to-text, and skips duplicates", () => {
    let s = say(dictating(), "पाणी जास्त प्या, आराम करा.");
    s = say(s, "आराम करा");
    expect(texts(s)).toEqual(["पाणी जास्त प्या", "आराम करा"]);
  });

  it("never blocks the commit or raises a safety flag", () => {
    const s = say(say(dictating(), "Take rest"), "Done");
    expect(s.stage).toBe("COMMITTED");
    expect(s.rows.every((r) => r.flags.length === 0)).toBe(true);
  });

  it("typed advice is marked typed", () => {
    expect(say(dictating(), "Drink plenty of fluids", "text").advice[0]?.source).toBe("typed");
  });

  it("advice spoken in the conversation (no write parchi) adds nothing", () => {
    const s = say(
      workflowReducer(createInitialState(), { type: "NEW_PATIENT", now: 1 }),
      "Take rest",
    );
    expect(s.advice).toEqual([]);
  });

  it("REMOVE_ADVICE removes by id, NEW_PATIENT clears all", () => {
    let s = say(dictating(), "Take rest. Steam inhalation.");
    const id = s.advice[0]?.id ?? "";
    s = workflowReducer(s, { type: "REMOVE_ADVICE", id });
    expect(texts(s)).toEqual(["Steam inhalation"]);
    s = workflowReducer(s, { type: "NEW_PATIENT", now: 9_000_000 });
    expect(s.advice).toEqual([]);
  });
});

describe("Gemini advice (APPLY_LLM, dictation)", () => {
  it("adds the English gloss to a matching local item and appends the rest as gemini", () => {
    // the doctor said both lines; the local parser only recognises the first as advice
    const s0 = say(say(dictating(), "Paani zyada piyo"), "Fir milte hain teen din baad");
    const lineId = s0.advice[0]?.lineId;
    const s = workflowReducer(s0, {
      type: "APPLY_LLM",
      mode: "dictation",
      now: 5_000_000,
      lineId,
      analysis: llm([
        { spoken: "paani zyada piyo", en: "Drink plenty of fluids." },
        { spoken: "fir milte hain teen din baad", en: "Review after 3 days." },
      ]),
    });
    expect(s.advice).toHaveLength(2);
    expect(s.advice[0]).toMatchObject({
      text: "Paani zyada piyo",
      en: "Drink plenty of fluids.",
      source: "voice",
    });
    expect(s.advice[1]).toMatchObject({
      text: "fir milte hain teen din baad",
      en: "Review after 3 days.",
      source: "gemini",
      lineId,
    });
    // local text is never removed or overwritten; a second identical response adds nothing
    const again = workflowReducer(s, {
      type: "APPLY_LLM",
      mode: "dictation",
      now: 5_000_001,
      lineId,
      analysis: llm([{ spoken: "Fir milte hain teen din baad", en: "Review after 3 days." }]),
    });
    expect(again.advice).toHaveLength(2);
  });

  it("an advice-only Gemini response still lands when nothing else changed", () => {
    const s = workflowReducer(say(dictating(), "Fir milte hain teen din baad"), {
      type: "APPLY_LLM",
      mode: "dictation",
      now: 5_000_000,
      analysis: llm([{ spoken: "Fir milte hain teen din baad", en: "Review after 3 days." }]),
    });
    expect(texts(s)).toEqual(["Fir milte hain teen din baad"]);
    expect(s.advice[0]?.source).toBe("gemini");
  });

  it("advice the doctor never said is dropped silently (never added)", () => {
    const base = say(dictating(), "Paani zyada piyo");
    const s = workflowReducer(base, {
      type: "APPLY_LLM",
      mode: "dictation",
      now: 5_000_000,
      analysis: llm([
        { spoken: "Complete bed rest", en: "Strict bed rest." },
        { spoken: "Avoid oily food", en: "Avoid oily food." },
      ]),
    });
    expect(texts(s)).toEqual(["Paani zyada piyo"]);
  });

  it("ignores advice in conversation mode", () => {
    const s0 = workflowReducer(createInitialState(), { type: "NEW_PATIENT", now: 1 });
    const s = workflowReducer(s0, {
      type: "APPLY_LLM",
      mode: "conversation",
      now: 2,
      analysis: llm([{ spoken: "Take rest", en: "Take rest." }]),
    });
    expect(s.advice).toEqual([]);
  });
});
