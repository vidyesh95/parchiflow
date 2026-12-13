import { describe, expect, it } from "vitest";
import { detectLang } from "@/lib/clinical/lang-detect";
import { visitCodeFromVisit } from "@/lib/visit/codec";
import { SAMPLE_VISIT } from "@/lib/visit/sample";
import type { PreviousVisit } from "@/lib/visit/types";
import { decodeVisit } from "@/lib/visit/codec";
import { createInitialState } from "../initial";
import { canLoadPreviousVisit, NO_PREVIOUS_PROMPT, workflowReducer } from "../reducer";
import type { InputSource, WorkflowState } from "../types";

let n = 0;
function say(state: WorkflowState, text: string, source: InputSource = "text"): WorkflowState {
  n += 1;
  const line = {
    id: `f${n}`,
    speaker: "doctor" as const,
    text,
    lang: detectLang(text).lang,
    ts: 5_000_000 + n * 1000,
  };
  return workflowReducer(state, { type: "UTTERANCE", line, source });
}
const act = workflowReducer;
const NOW = 5_000_000;

const ADULT: PreviousVisit = {
  visitNo: "261210101700",
  date: new Date("2026-12-10T10:17:00+05:30").toISOString(),
  uhid: "PF0000000042",
  name: "Sunita Patil",
  age: 40,
  sex: "F",
  weightKg: 60,
  lang: "hi-IN",
  diagnosis: "Viral fever",
  icd10: "B34.9",
  complaints: [{ term: "Fever", days: 2 }],
  meds: [{ drugId: "dolo-650", frequency: "TDS", durationDays: 5, meal: "after_food" }],
  labs: [],
};
const analyzeCount = (s: WorkflowState) => s.effects.filter((e) => e.type === "analyze").length;
const loaded = (v: PreviousVisit) =>
  act(createInitialState(), { type: "LOAD_PREVIOUS_VISIT", visit: v, now: NOW });

describe("LOAD_PREVIOUS_VISIT", () => {
  it("starts a fresh consult with the patient and the visit", () => {
    const s = loaded(ADULT);
    expect(s.stage).toBe("LISTENING");
    expect(s.consultStartedAt).toBe(NOW);
    expect(s.previousVisit).toEqual(ADULT);
    expect(s.patient).toMatchObject({
      name: "Sunita Patil",
      age: 40,
      sex: "F",
      weightKg: 60,
      lang: "hi-IN",
      uhid: "PF0000000042",
    });
    expect(s.patientLangSource).toBe("auto");
    expect(s.lastCommand).toBe("follow-up loaded");
    expect(s.rows).toEqual([]);
  });

  it("works after a commit and resets with the next fresh consult", () => {
    let s = say(
      act(createInitialState(), { type: "NEW_PATIENT", now: NOW }),
      "Tab Dolo 650 TDS for 3 days",
    );
    s = say(s, "Done");
    expect(s.stage).toBe("COMMITTED");
    s = act(s, { type: "LOAD_PREVIOUS_VISIT", visit: ADULT, now: NOW + 99 });
    expect(s.previousVisit).toBe(ADULT);
    expect(s.rows).toEqual([]);
    s = act(s, { type: "NEW_PATIENT", now: NOW + 200 });
    expect(s.previousVisit).toBeNull();
  });

  it("is refused mid-consult once the parchi has rows", () => {
    const mid = say(
      act(createInitialState(), { type: "NEW_PATIENT", now: NOW }),
      "Tab Dolo 650 TDS for 3 days",
    );
    expect(canLoadPreviousVisit(mid)).toBe(false);
    expect(act(mid, { type: "LOAD_PREVIOUS_VISIT", visit: ADULT, now: NOW + 5 })).toBe(mid);
  });

  it("CLEAR_PREVIOUS_VISIT drops it", () => {
    expect(act(loaded(ADULT), { type: "CLEAR_PREVIOUS_VISIT" }).previousVisit).toBeNull();
  });
});

describe("REPEAT_PREVIOUS", () => {
  it("adds the medicines through the dictation path, with no analyze effect", () => {
    const s = act(loaded(ADULT), { type: "REPEAT_PREVIOUS", now: NOW + 10 });
    expect(s.rows.map((r) => r.drugId)).toEqual(["dolo-650"]);
    expect(s.rows[0]).toMatchObject({
      frequency: "TDS",
      durationDays: 5,
      confidence: 1,
      brand: "Dolo 650",
    });
    expect(s.rows[0]?.rawText).toMatch(/^Repeat from \d{2}-Dec: Dolo 650 TDS 5 days$/);
    expect(analyzeCount(s)).toBe(0);
    expect(s.stage).toBe("COUNTDOWN");
    expect(s.lastCommand).toBe("repeat");
  });

  it("skips medicines already on the parchi", () => {
    let s = act(loaded(ADULT), { type: "REPEAT_PREVIOUS", now: NOW + 10 });
    const again = act(s, { type: "REPEAT_PREVIOUS", now: NOW + 20 });
    expect(again.rows).toHaveLength(1);
    s = say(s, "Cetirizine 10 mg at night for 5 days");
    expect(act(s, { type: "REPEAT_PREVIOUS", now: NOW + 30 }).rows).toHaveLength(2);
  });

  it("does nothing without a loaded visit or once committed", () => {
    const empty = act(createInitialState(), { type: "REPEAT_PREVIOUS", now: NOW });
    expect(empty.rows).toEqual([]);
    expect(empty.stage).toBe("IDLE");
    let s = act(loaded(ADULT), { type: "REPEAT_PREVIOUS", now: NOW + 1 });
    s = say(s, "Done");
    expect(s.stage).toBe("COMMITTED");
    expect(act(s, { type: "REPEAT_PREVIOUS", now: NOW + 2 })).toBe(s);
  });

  it("re-checks today's patient: the toddler sample ends in SAFETY_HOLD with the cough-cold advisory", () => {
    const visit = decodeVisit(visitCodeFromVisit(SAMPLE_VISIT));
    expect(visit).not.toBeNull();
    const s = act(loaded(visit as PreviousVisit), { type: "REPEAT_PREVIOUS", now: NOW + 10 });
    expect(s.patient).toMatchObject({ name: "Aarav Joshi", age: 1, weightKg: 11 });
    expect(s.rows.map((r) => r.drugId)).toEqual(["cpm-phenylephrine-drops"]);
    expect(s.stage).toBe("SAFETY_HOLD");
    const f = s.findings.find((x) => x.ruleId === "cough-cold-under-2");
    expect(f?.severity).toBe("critical");
    expect(f?.status).toBe("open");
    expect(analyzeCount(s)).toBe(0);
  });
});

describe("repeat command (voice / typed)", () => {
  it.each([
    "repeat previous medicines",
    "same medicines as last time",
    "wahi dawai",
    "Repeat last prescription.",
  ])("%s repeats the loaded visit", (text) => {
    const s = say(loaded(ADULT), text);
    expect(s.rows.map((r) => r.drugId)).toEqual(["dolo-650"]);
    expect(analyzeCount(s)).toBe(0);
    expect(s.lastCommand).toBe("repeat");
    expect(s.previousVisit).toBe(ADULT);
    expect(s.transcript.at(-1)?.text).toBe(text);
  });

  it("with no visit loaded it only speaks a hint and changes no rows", () => {
    const base = act(createInitialState(), { type: "NEW_PATIENT", now: NOW });
    const s = say(base, "repeat previous medicines");
    expect(s.rows).toEqual([]);
    expect(s.stage).toBe(base.stage);
    expect(s.effects.map((e) => (e.type === "speak" ? e.text : e.type))).toEqual([
      NO_PREVIOUS_PROMPT,
    ]);
  });

  it("a typed command is not eaten as a medicine order", () => {
    const s = say(loaded(ADULT), "repeat previous medicines", "text");
    expect(s.rows).toHaveLength(1);
    expect(s.rows[0]?.rawText).toMatch(/^Repeat from/);
  });
});

describe("follow-up codes never reach the analyzer", () => {
  it("a PFV1. utterance changes nothing", () => {
    const code = visitCodeFromVisit(SAMPLE_VISIT);
    for (const base of [createInitialState(), loaded(ADULT)]) {
      for (const source of ["text", "mic"] as const) {
        const s = say(base, `  ${code}`, source);
        expect(s).toBe(base);
        expect(analyzeCount(s)).toBe(0);
      }
    }
  });
});

describe("a different patient does not inherit the scanned paper", () => {
  it("drops the UHID and the follow-up visit when the name changes", () => {
    const visit = decodeVisit(visitCodeFromVisit(SAMPLE_VISIT)) as PreviousVisit;
    const s = act(loaded(visit), {
      type: "SET_PATIENT",
      patch: { name: "Ramesh Kumar", age: 34, sex: "M" },
      now: NOW + 5,
    });
    expect(s.patient.uhid).toBeUndefined();
    expect(s.previousVisit).toBeNull();
    const same = act(loaded(visit), { type: "SET_PATIENT", patch: { weightKg: 12 }, now: NOW + 5 });
    expect(same.patient.uhid).toBe(visit.uhid);
    expect(same.previousVisit).not.toBeNull();
  });
});
