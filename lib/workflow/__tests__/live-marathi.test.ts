import { describe, expect, it } from "vitest";
import { detectSpeaker } from "@/lib/clinical/lexicon";
import { normalize } from "@/lib/clinical/normalize";
import type { TranscriptLine } from "@/lib/clinical/types";
import { createInitialState } from "../initial";
import { workflowReducer } from "../reducer";
import type { WorkflowState } from "../types";

/**
 * The live-mic Marathi test from docs/live-marathi-test.md, played the way the cockpit feeds
 * mic speech: no speaker hint (the engine guesses doctor vs patient from the words), no "?"
 * (Chrome's mr-IN recogniser rarely punctuates), every line tagged with the picked language.
 */
const CONSULT_A = [
  "डॉक्टर मला चार दिवसांपासून खूप ताप आहे आणि सगळं अंग दुखतं",
  "डोकं दुखतं का डोळ्यामागे दुखतं का",
  "हो डोकं दुखतं आणि डोळ्यामागे पण दुखतं",
  "हिरड्यांतून रक्त येतं का अंगावर पुरळ आहे का",
  "नाही असं काही नाही",
  "राइट पर्ची",
  "Diagnosis viral fever suspected dengue. Tab Brufen 400 TDS for 3 days khane ke baad. Tab Panto 40 OD for 5 days khane se pehle.",
  "Haan Pan 40",
  "Haan badal do",
  "Advise CBC and Dengue NS1 test",
  "Done parchi",
];

const CONSULT_B = [
  "डॉक्टर मला दोन दिवसांपासून घसा दुखतो आणि खोकला आहे",
  "ताप आहे का धाप लागते का",
  "थोडा ताप आहे",
  "Write parchi",
  "Diagnosis pharyngitis. Tab Azithro 500 OD for 3 days khane ke baad. Tab Levocet 5 HS for 5 days.",
  "Azithromycin",
  "Line 2 hatao",
  "Override because tonsils have pus",
  "Done parchi",
];

function play(lines: string[]): WorkflowState[] {
  let now = 2_000_000;
  let state = workflowReducer(createInitialState(), { type: "NEW_PATIENT", now });
  state = workflowReducer(state, {
    type: "SET_PATIENT",
    patch: { name: "Sunita Patil", age: 68, sex: "F", weightKg: 58 },
  });
  state = workflowReducer(state, { type: "SET_LANG_MODE", mode: "manual", lang: "mr-IN" });
  const snaps: WorkflowState[] = [];
  lines.forEach((text, i) => {
    now += 4000;
    if (state.effects.length > 0)
      state = workflowReducer(state, { type: "ACK_EFFECTS", ids: state.effects.map((e) => e.id) });
    if (state.askedEffectId && state.answerOpenAt === null) {
      state = workflowReducer(state, {
        type: "ANSWER_WINDOW_OPEN",
        effectId: state.askedEffectId,
        now,
      });
    }
    const line: TranscriptLine = { id: `mic${i}`, speaker: "doctor", text, lang: "mr-IN", ts: now };
    state = workflowReducer(state, { type: "UTTERANCE", line, source: "mic" });
    snaps.push(state);
  });
  return snaps;
}

const said = (s: WorkflowState) => s.effects.flatMap((e) => (e.type === "speak" ? [e.text] : []));
const asked = (s: WorkflowState) => s.nudges.filter((n) => n.asked).map((n) => n.id);

describe("Marathi speech helpers", () => {
  it("reads unpunctuated Marathi questions as the doctor and answers as the patient", () => {
    expect(detectSpeaker("डोकं दुखतं का डोळ्यामागे दुखतं का")).toBe("doctor");
    expect(detectSpeaker("ताप किती दिवसांपासून आहे")).toBe("doctor");
    expect(detectSpeaker("ulti hote ka")).toBe("doctor");
    expect(detectSpeaker("मला चार दिवसांपासून ताप आहे")).toBe("patient");
    expect(detectSpeaker("नाही असं काही नाही")).toBe("patient");
    expect(detectSpeaker("मुझे पेट का दर्द है")).toBe("patient");
  });

  it("splits 'since N days' so the duration is read", () => {
    expect(normalize("चार दिवसांपासून")).toBe("4 दिवस पासून");
    expect(normalize("दोन दिवसापासून")).toBe("2 दिवस पासून");
    expect(normalize("4 divasanpasun")).toBe("4 divas pasun");
  });
});

describe("live Marathi consult A: dengue, nudges, misheard drug, swap", () => {
  const s = play(CONSULT_A);

  it("tells patient and doctor apart and builds the dengue picture", () => {
    expect(s.map((x) => x.transcript.at(-1)?.speaker).slice(0, 5)).toEqual([
      "patient",
      "doctor",
      "patient",
      "doctor",
      "patient",
    ]);
    const sym = s[2]!.symptoms;
    expect(sym.find((x) => x.key === "fever")?.durationDays).toBe(4);
    expect(sym.map((x) => x.key)).toEqual(
      expect.arrayContaining(["myalgia", "headache", "retro_orbital"]),
    );
    expect(s[2]!.differentials[0]).toMatchObject({ id: "dengue", likelihood: "high" });
  });

  it("the doctor's questions close the dengue nudges", () => {
    expect(asked(s[4]!)).toEqual(
      expect.arrayContaining(["dengue.retro_orbital", "dengue.bleeding", "dengue.rash"]),
    );
  });

  it("confirms the misheard Panto first, then offers the paracetamol swap", () => {
    expect(said(s[6]!)).toEqual([
      "Doctor, I may have misheard line 2. Did you mean Pan 40 or Pan-D 40?",
    ]);
    expect(said(s[7]!)).toEqual([
      "Doctor, Ibuprofen may worsen bleeding in suspected dengue. Shall I replace it with Paracetamol 650?",
    ]);
    expect(said(s[8]!)).toEqual(["Swapped. Paracetamol 650, three times a day."]);
    expect(s[8]!.rows.map((r) => r.drugId)).toEqual(["dolo-650", "pan-40"]);
  });

  it("records the labs and syncs in Marathi", () => {
    expect(s[9]!.labs.map((l) => l.name)).toEqual(["CBC", "Dengue NS1 Antigen"]);
    expect(s[10]!.stage).toBe("COMMITTED");
    expect(said(s[10]!)).toEqual([
      "Prescription synced. Family instructions are ready in Marathi.",
    ]);
  });
});

describe("live Marathi consult B: look-alike, delete line, voice override", () => {
  const s = play(CONSULT_B);

  it("asks the look-alike question and resolves it by voice", () => {
    expect(asked(s[1]!)).toEqual(expect.arrayContaining(["urti.dyspnoea", "urti.fever"]));
    expect(said(s[4]!)).toEqual(["Doctor, did you mean Azithromycin 500mg or Erythromycin?"]);
    expect(s[5]!.rows[0]!.flags).toEqual([]);
  });

  it("deletes a line, overrides the stewardship warning with a reason, and syncs", () => {
    expect(s[6]!.rows.map((r) => r.drugId)).toEqual(["azithral-500"]);
    expect(s[7]!.findings.find((f) => f.ruleId === "urti-antibiotic")).toMatchObject({
      status: "overridden",
      overrideReason: "tonsils have pus",
    });
    expect(said(s[7]!)).toEqual(["Understood. Azithromycin stays; your reason is logged."]);
    expect(s[8]!.stage).toBe("COMMITTED");
  });
});

describe("voice 'naya patient' in a Marathi OPD", () => {
  it("keeps the doctor's manual language (the button still resets to Auto)", () => {
    let s = workflowReducer(createInitialState(), { type: "NEW_PATIENT", now: 1 });
    s = workflowReducer(s, { type: "SET_LANG_MODE", mode: "manual", lang: "mr-IN" });
    const line: TranscriptLine = {
      id: "np",
      speaker: "doctor",
      text: "ParchiFlow naya patient",
      lang: "mr-IN",
      ts: 2,
    };
    const voice = workflowReducer(s, { type: "UTTERANCE", line, source: "mic" });
    expect(voice.lastCommand).toBe("naya patient");
    expect(voice.patientLangSource).toBe("manual");
    expect(voice.patient.lang).toBe("mr-IN");
    const button = workflowReducer(s, { type: "NEW_PATIENT", now: 3 });
    expect(button.patientLangSource).toBe("auto");
    expect(button.patient.lang).toBe("en-IN");
  });

  it("an auto-detected language still resets for the next patient", () => {
    let s = workflowReducer(createInitialState(), { type: "NEW_PATIENT", now: 1 });
    const mr: TranscriptLine = {
      id: "p",
      speaker: "patient",
      text: "मला ताप आहे",
      lang: "mr-IN",
      ts: 2,
    };
    s = workflowReducer(s, { type: "UTTERANCE", line: mr, source: "mic" });
    expect(s.patient.lang).toBe("mr-IN");
    const line: TranscriptLine = {
      id: "np",
      speaker: "doctor",
      text: "naya patient",
      lang: "en-IN",
      ts: 3,
    };
    const next = workflowReducer(s, { type: "UTTERANCE", line, source: "mic" });
    expect(next.patientLangSource).toBe("auto");
    expect(next.patientLangLocked).toBe(false);
  });
});
