import { describe, expect, it } from "vitest";
import { detectCommand } from "@/lib/clinical/commands";
import { detectLang } from "@/lib/clinical/lang-detect";
import { parseDictation } from "@/lib/clinical/rx-parser";
import type { TranscriptLine } from "@/lib/clinical/types";
import { createInitialState } from "../initial";
import { looksLikeRxLine, REVIEW_PROMPT, workflowReducer } from "../reducer";
import type { Stage, WorkflowAction, WorkflowState } from "../types";

/** Mentors will talk to the app in plain English, off-script: no "write parchi" / "done parchi". */

let clock = 1_000_000;
let seq = 0;

function say(
  state: WorkflowState,
  text: string,
  extra: {
    source?: "mic" | "simulator";
    speaker?: TranscriptLine["speaker"];
    speakerFixed?: boolean;
  } = {},
): WorkflowState {
  clock += 1500;
  const line: TranscriptLine = {
    id: `o${(seq += 1)}`,
    speaker: extra.speaker ?? "doctor",
    text,
    lang: detectLang(text).lang,
    ts: clock,
  };
  const action: WorkflowAction = {
    type: "UTTERANCE",
    line,
    source: extra.source ?? "mic",
    ...(extra.speakerFixed ? { speakerFixed: true } : {}),
  };
  return workflowReducer(state, action);
}

function start(): WorkflowState {
  return workflowReducer(createInitialState(), { type: "NEW_PATIENT", now: clock });
}

function dictating(...lines: string[]): WorkflowState {
  let s = say(start(), "Write prescription");
  for (const l of lines) s = say(s, l);
  return s;
}

const brands = (s: WorkflowState) => s.rows.map((r) => r.brand.toLowerCase());
const IN_PARCHI: Stage[] = ["DICTATING", "COUNTDOWN", "REVIEW", "SAFETY_HOLD"];

function inReview(): WorkflowState {
  const s = dictating("Tab Dolo 650 TDS for 3 days after food");
  const review = workflowReducer(s, { type: "TICK", now: clock + 11_000 });
  expect(review.stage).toBe("REVIEW");
  expect(review.effects.some((e) => e.type === "speak" && e.text === REVIEW_PROMPT)).toBe(true);
  return review;
}
const first = (t: string) => parseDictation(t, "en-IN").rows[0];
const base3 = () =>
  dictating(
    "Tab Dolo 650 TDS for 3 days",
    "Tab Azithral 500 OD for 3 days",
    "Tab Cetzine 10 HS for 5 days",
  );
const base2 = () => dictating("Tab Dolo 650 TDS for 3 days", "Tab Azithral 500 OD for 3 days");

describe("1. plain-English / Hinglish Rx lines start dictation by themselves", () => {
  it.each([
    "Give paracetamol 650 three times a day for 3 days after food",
    "Also cetirizine 10 mg at night for 5 days",
    "Pantoprazole 40 mg once daily before breakfast for 2 weeks",
    "Prescribe amoxicillin 500 mg thrice daily for 5 days",
    "Dolo 650 din mein teen baar khane ke baad paanch din",
  ])("%s", (text) => {
    const s = say(start(), text);
    expect(s.rows.length).toBe(1);
    expect(IN_PARCHI).toContain(s.stage);
    expect(s.transcript.at(-1)?.speaker).toBe("doctor");
  });

  it("keeps parsing further lines as dictation and takes the schedule right", () => {
    let s = say(start(), "Give paracetamol 650 three times a day for 3 days after food");
    s = say(s, "Also cetirizine 10 mg at night for 5 days");
    expect(s.rows).toHaveLength(2);
    expect(s.rows[0]).toMatchObject({ frequency: "TDS", durationDays: 3, meal: "after_food" });
    expect(s.rows[1]).toMatchObject({ frequency: "HS", durationDays: 5 });
  });

  it("works after conversation too (LISTENING with symptoms)", () => {
    let s = say(start(), "Patient has fever for three days with headache");
    expect(s.stage).toBe("LISTENING");
    s = say(s, "Give paracetamol 650 three times a day for 3 days");
    expect(s.rows).toHaveLength(1);
  });

  it("two drugs in one line", () => {
    const s = say(start(), "Give Dolo 650 TDS for 3 days and Azithromycin 500 OD for 3 days");
    expect(s.rows).toHaveLength(2);
  });

  it.each([
    "I took Dolo 650 three times a day for 3 days",
    "I have been taking paracetamol 650 twice a day for 5 days",
    "I was given azithromycin 500 once daily for 3 days",
    "I am taking Dolo 650 thrice a day",
    "taking paracetamol 650 three times a day",
    "Dolo 650 teen baar liya tha paanch din",
    "Maine paracetamol 650 din mein teen baar li thi",
    "Dolo 650 kha raha hoon teen din se",
    "doctor ne azithromycin 500 di thi teen din",
    "Do you take paracetamol 650 three times a day?",
    "paracetamol",
    "I think I had paracetamol",
  ])("history / question is not an order: %s", (text) => {
    const s = say(start(), text);
    expect(s.rows).toHaveLength(0);
    expect(s.stage).toBe("LISTENING");
  });

  it("simulator patient lines never start dictation", () => {
    const text = "Dolo 650 three times a day for 3 days";
    const s = say(start(), text, { source: "simulator", speaker: "patient" });
    expect(s.rows).toHaveLength(0);
    expect(s.stage).toBe("LISTENING");
    const fixed = say(start(), text, { speakerFixed: true, speaker: "patient" });
    expect(fixed.rows).toHaveLength(0);
    expect(looksLikeRxLine(text, "en-IN", { patientFixed: true })).toBe(false);
    expect(looksLikeRxLine(text, "en-IN")).toBe(true);
  });

  it("a lone strength + duration without a known drug does not start anything", () => {
    expect(say(start(), "Fever for 3 days").rows).toHaveLength(0);
    expect(say(start(), "It has been 5 days since the cough").stage).toBe("LISTENING");
  });
});

describe("2. 'done' synonyms need a parchi", () => {
  const DONE = [
    "done",
    "finish",
    "finished",
    "complete",
    "save",
    "save prescription",
    "submit",
    "print",
    "print prescription",
    "that's it",
    "all done",
    "ok done",
    "done prescription",
    "prescription done",
    "end consultation",
    "sign it",
    "sync",
    "Okay, done.",
    "Done please",
  ];
  it.each(DONE)("%s", (text) => {
    for (const stage of IN_PARCHI) {
      expect([stage, detectCommand(text, { stage, itemCount: 1 })]).toEqual([
        stage,
        { type: "done" },
      ]);
    }
  });

  it.each(DONE)("%s stays null in LISTENING / IDLE / with no rows / without context", (text) => {
    expect(detectCommand(text, { stage: "LISTENING", symptomCount: 2, itemCount: 0 })).toBeNull();
    expect(detectCommand(text, { stage: "IDLE" })).toBeNull();
    expect(detectCommand(text, { stage: "DICTATING", itemCount: 0 })).toBeNull();
    expect(detectCommand(text)).toBeNull();
  });

  it.each([
    "done with the fever now take the medicine",
    "I am not done talking about the pain",
    "the report is complete and the tests are done",
    "that's it for the cough but the fever is still there",
  ])("not as a long sentence: %s", (text) => {
    expect(detectCommand(text, { stage: "COUNTDOWN", itemCount: 2 })).toBeNull();
  });

  it("end to end: 'that's it' conversation in LISTENING signs nothing; with rows it syncs", () => {
    let s = say(start(), "Patient has fever for three days with headache");
    s = say(s, "That's it");
    expect(s.stage).toBe("LISTENING");

    const d = say(dictating("Tab Dolo 650 TDS for 3 days"), "all done");
    expect(d.stage).toBe("COMMITTED");
    expect(d.effects.some((e) => e.type === "print")).toBe(true);
  });

  it("is still blocked by an open safety flag", () => {
    const s = say(dictating("Tab Zorblax 20 once daily for 5 days"), "done");
    expect(s.stage).not.toBe("COMMITTED");
  });
});

describe("3. start / new-patient synonyms", () => {
  it.each([
    "prescription",
    "new prescription",
    "rx",
    "medicines",
    "let's prescribe",
    "ok prescription please",
  ])("%s starts dictation in LISTENING / IDLE", (text) => {
    expect(detectCommand(text, { stage: "LISTENING", symptomCount: 0 })?.type).toBe(
      "start_dictation",
    );
    expect(detectCommand(text, { stage: "IDLE" })?.type).toBe("start_dictation");
    expect(say(start(), text).stage).toBe("DICTATING");
  });

  it.each(["prescription", "new prescription", "rx", "medicines"])(
    "%s is null elsewhere",
    (text) => {
      expect(detectCommand(text, { stage: "DICTATING" })).toBeNull();
      expect(detectCommand(text, { stage: "REVIEW", itemCount: 1 })).toBeNull();
      expect(detectCommand(text)).toBeNull();
    },
  );

  it.each([
    "the prescription is on the table",
    "do you take any medicines regularly",
    "she is on medicines for sugar",
  ])("not inside a sentence: %s", (text) => {
    expect(detectCommand(text, { stage: "LISTENING", symptomCount: 1 })).toBeNull();
  });

  it.each([
    "new consultation",
    "new consult",
    "start new consult",
    "start new consultation",
    "new case",
  ])("%s resets to a new patient", (text) => {
    expect(detectCommand(text)).toEqual({ type: "new_patient" });
    expect(detectCommand(text, { stage: "DICTATING", itemCount: 1 })).toEqual({
      type: "new_patient",
    });
  });

  it("bare 'next' and long sentences are not new patient", () => {
    expect(detectCommand("next")).toBeNull();
    expect(
      detectCommand("this is a new case of fever that came from the village", {
        stage: "LISTENING",
      }),
    ).toBeNull();
  });
});

describe("4. REVIEW confirmation by plain yes", () => {
  it.each([
    "yes",
    "yeah",
    "ok",
    "okay",
    "looks good",
    "correct",
    "fine",
    "haan",
    "theek hai",
    "sahi hai",
    "go ahead",
    "Yes, looks good.",
    "haan theek hai",
  ])("%s confirms in REVIEW", (text) => {
    const s = say(inReview(), text);
    expect(s.stage).toBe("COMMITTED");
    expect(s.effects.some((e) => e.type === "print")).toBe(true);
  });

  it.each(["yes", "ok", "looks good", "theek hai"])("%s is nothing outside REVIEW", (text) => {
    for (const stage of ["LISTENING", "DICTATING", "COUNTDOWN", "SAFETY_HOLD", "IDLE"] as Stage[]) {
      expect([stage, detectCommand(text, { stage, itemCount: 1 })]).toEqual([stage, null]);
    }
    expect(detectCommand(text)).toBeNull();
    const c = say(dictating("Tab Dolo 650 TDS for 3 days"), text);
    expect(c.stage).toBe("COUNTDOWN");
  });

  it("only short utterances; a pending question keeps the yes", () => {
    expect(
      detectCommand("yes but add one more medicine for the cough", {
        stage: "REVIEW",
        itemCount: 1,
      }),
    ).toBeNull();
    expect(detectCommand("yes", { stage: "REVIEW", itemCount: 1, questionOpen: true })).toBeNull();
    const s = say(inReview(), "ok but change the dose of dolo first");
    expect(s.stage).toBe("REVIEW");
  });
});

describe("5. frequency notation and duration", () => {
  it.each([
    ["Tab Dolo 650 1-0-1 for 5 days", "BD", 5],
    ["Tab Dolo 650 1 0 1 for 5 days", "BD", 5],
    ["Tab Dolo 650 one zero one for 5 days", "BD", 5],
    ["Tab Dolo 650 1-1-1 for 5 days", "TDS", 5],
    ["Tab Dolo 650 1-1-1-1 for 5 days", "QID", 5],
    ["Tab Dolo 650 1-0-0 for 5 days", "OD", 5],
    ["Tab Dolo 650 0-0-1 for 5 days", "HS", 5],
    ["Tab Dolo 650 0 1 1 for 5 days", "BD", 5],
    ["Dolo 650 1-0-1 for 5 days", "BD", 5],
    ["Metformin 500 mg morning and night for 30 days", "BD", 30],
    ["Metformin 500 mg morning and evening for 30 days", "BD", 30],
    ["Metformin 500 mg subah shaam for 30 days", "BD", 30],
    ["Metformin 500 mg morning afternoon and night for 30 days", "TDS", 30],
    ["Metformin 500 mg morning afternoon night for 30 days", "TDS", 30],
    ["Paracetamol 500 twice a day for a week", "BD", 7],
    ["Paracetamol 500 twice a day for 2 weeks", "BD", 14],
    ["Paracetamol 500 twice a day x 3 days", "BD", 3],
    ["Cetirizine once at bedtime for 5 days", "HS", 5],
  ])("%s", (text, freq, days) => {
    expect(first(text)).toMatchObject({ frequency: freq, durationDays: days });
  });

  it("does not read a strength or the 'din mein' per-day phrase as a duration", () => {
    expect(first("Dolo 650 din mein 3 baar khane ke baad 5 din")).toMatchObject({
      frequency: "TDS",
      durationDays: 5,
    });
    expect(first("Tab Dolo 650 1 0 1 mg")?.frequency).not.toBe("BD");
  });
});

describe("6. no drug is silently dropped while dictating", () => {
  it("known drug with 'when needed' is SOS", () => {
    const s = dictating("Ondansetron 4 mg when needed for vomiting");
    expect(s.rows).toHaveLength(1);
    expect(s.rows[0]).toMatchObject({ drugId: "ondem-4", frequency: "SOS" });
  });

  it("unrecognised drug-like line becomes a row the doctor sees, flagged", () => {
    const s = dictating("Vitamin D3 60000 once a week for 8 weeks");
    expect(s.rows).toHaveLength(1);
    expect(s.rows[0]?.durationDays).toBe(56);
    expect(s.rows[0]?.flags.length).toBeGreaterThan(0);
    expect(s.stage).toBe("SAFETY_HOLD");
  });

  it("unknown name with strength + frequency", () => {
    const s = dictating("Zorblax 20 mg twice daily");
    expect(s.rows).toHaveLength(1);
    expect(s.rows[0]?.flags.map((f) => f.kind)).toContain("unknown_drug");
  });

  it.each([
    "Patient has fever for 3 days",
    "Make it 5 days",
    "keep it",
    "the report will be ready in 3 days",
    "come back after 5 days if no relief",
    "fever for 3 days and cough",
  ])("chatter is not a drug: %s", (text) => {
    const s = dictating(text);
    expect(s.rows).toHaveLength(0);
  });
});

describe("7. remove by drug name", () => {
  it.each([
    ["remove azithral", "azithral"],
    ["delete the paracetamol", "dolo"],
    ["Drop cetirizine", "cetzine"],
    ["azithral hatao", "azithral"],
    ["stop the cetirizine", "cetzine"],
    ["please remove azithromycin", "azithral"],
  ])("%s", (text, gone) => {
    const before = base3();
    expect(before.rows).toHaveLength(3);
    const s = say(before, text);
    expect(s.rows).toHaveLength(2);
    expect(brands(s).some((b) => b.includes(gone))).toBe(false);
    expect(s.rows.map((r) => r.line)).toEqual([1, 2]);
    // the record logs it, same as "delete line N"
    expect(s.removedMolecules.length).toBeGreaterThan(before.removedMolecules.length);
  });

  it("matches nothing / ambiguous -> no change", () => {
    const s = base3();
    expect(say(s, "remove ibuprofen").rows).toHaveLength(3);
    expect(say(s, "remove it").rows).toHaveLength(3);
    expect(say(s, "remove line 9").rows).toHaveLength(3);
  });

  it("only with a parchi in dictation stages", () => {
    expect(detectCommand("remove azithral")).toBeNull();
    expect(detectCommand("remove azithral", { stage: "LISTENING" })).toBeNull();
    expect(detectCommand("stop smoking", { stage: "LISTENING", symptomCount: 2 })).toBeNull();
    expect(detectCommand("remove azithral", { stage: "COUNTDOWN", itemCount: 2 })).toEqual({
      type: "delete_drug",
      name: "azithral",
    });
  });

  it("delete by name also works in REVIEW and stays in REVIEW", () => {
    const review = workflowReducer(base3(), { type: "TICK", now: clock + 11_000 });
    expect(review.stage).toBe("REVIEW");
    const s = say(review, "remove azithral");
    expect(s.rows).toHaveLength(2);
    expect(s.stage).toBe("REVIEW");
  });

  it("a pending spoken question keeps precedence: 'yes remove it' is the answer", () => {
    let s = say(
      start(),
      "Patient has high fever for 4 days, severe body ache and pain behind the eyes",
    );
    s = say(s, "Write prescription");
    s = say(s, "Paracetamol 650 three times a day for 3 days");
    s = say(s, "Ibuprofen 400 twice a day for 3 days");
    expect(s.askedEffectId).not.toBeNull();
    s = workflowReducer(s, {
      type: "ANSWER_WINDOW_OPEN",
      effectId: s.askedEffectId ?? undefined,
      now: clock + 4000,
    });
    clock += 4000;
    s = say(s, "yes remove it");
    expect(brands(s).some((b) => b.includes("ibuprofen"))).toBe(false);
    expect(s.rows).toHaveLength(1);
    expect(s.effects.some((e) => e.type === "speak" && e.text.startsWith("Dropped"))).toBe(true);
  });
});

describe("8. edit a row by voice", () => {
  it("'make it 5 days' edits the last row", () => {
    const s = say(base2(), "make it 5 days");
    expect(s.rows).toHaveLength(2);
    expect(s.rows[1]).toMatchObject({ durationDays: 5, frequency: "OD" });
    expect(s.rows[0]).toMatchObject({ durationDays: 3, frequency: "TDS" });
  });

  it("'make it twice a day' edits frequency of the last row", () => {
    expect(say(base2(), "make it twice a day").rows[1]).toMatchObject({
      frequency: "BD",
      durationDays: 3,
    });
  });

  it("'change Dolo to twice a day' edits the named row", () => {
    const s = say(base2(), "change Dolo to twice a day");
    expect(s.rows[0]).toMatchObject({ frequency: "BD", durationDays: 3 });
    expect(s.rows[1]).toMatchObject({ frequency: "OD" });
  });

  it("'change azithral to 5 days'", () => {
    expect(say(base2(), "change azithral to 5 days").rows[1]?.durationDays).toBe(5);
  });

  it("an unknown name or nothing schedule-like is not an edit", () => {
    expect(say(base2(), "change ibuprofen to twice a day").rows.map((r) => r.frequency)).toEqual([
      "TDS",
      "OD",
    ]);
    expect(detectCommand("make it better", { stage: "COUNTDOWN", itemCount: 1 })).toBeNull();
    expect(detectCommand("make it 5 days", { stage: "LISTENING" })).toBeNull();
  });

  it("the bare word 'change' still works", () => {
    expect(detectCommand("change")).toEqual({ type: "change" });
  });
});

describe("echo safety: the assistant's own prompts are never these commands", () => {
  const SPOKEN = [
    "Dropped. Paracetamol stays for fever.",
    "Prescription synced. Family instructions are ready in English.",
    REVIEW_PROMPT,
    "Line 3 repeats Paracetamol from line 1. Should both stay, or only one?",
    "Doctor, Ibuprofen may worsen bleeding in suspected dengue. Paracetamol already covers the fever. Shall I drop Ibuprofen?",
    "I could not recognise Zorblax on line 2. Say the medicine name again or delete the line.",
    "Listening, doctor.",
    "Doctor, Dolo is still on hold.",
    "Doctor, I may have misheard line 2. Did you mean Azithromycin or Erythromycin?",
  ];
  it.each(SPOKEN)("%s", (text) => {
    for (const stage of ["LISTENING", "IDLE", ...IN_PARCHI] as Stage[]) {
      const cmd = detectCommand(text, { stage, symptomCount: 2, itemCount: 2 });
      expect([stage, cmd]).toEqual([stage, null]);
    }
  });
});
