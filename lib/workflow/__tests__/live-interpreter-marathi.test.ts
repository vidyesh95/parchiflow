import { describe, expect, it } from "vitest";
import type { LangCode, TranscriptLine } from "@/lib/clinical/types";
import { shouldInterpretDoctor, shouldTranslatePatient } from "@/lib/interpreter/policy";
import { createInitialState } from "../initial";
import { workflowReducer } from "../reducer";
import type { WorkflowState } from "../types";

/**
 * docs/live-interpreter-marathi.md, played the way ParchiCockpit feeds the mic with the
 * Interpreter switch ON: in LISTENING each line carries the turn's speaker (speakerFixed) and
 * language (doctor en-IN, patient mr-IN); outside LISTENING the interpreter is inactive and the
 * mic ingests as usual (manual मराठी → lang mr-IN, speaker derived).
 */
type Turn = "doctor" | "patient";
type Step = [Turn, string];

const CONSULT_A: Step[] = [
  ["doctor", "Tell me, what problem do you have, and since when?"],
  ["patient", "डॉक्टर, मला चार दिवसांपासून खूप ताप आहे आणि सगळं अंग दुखतं."],
  ["doctor", "Any headache? Any pain behind the eyes?"],
  ["patient", "हो, डोकं दुखतं आणि डोळ्यामागे पण दुखतं."],
  ["doctor", "Any bleeding from the gums? Any rash on the body?"],
  ["patient", "नाही, असं काही नाही."],
  ["doctor", "Write parchi."],
  [
    "doctor",
    "Diagnosis viral fever, suspected dengue. Tab Brufen 400 TDS for 3 days after food. Tab Panto 40 OD for 5 days before food.",
  ],
  ["doctor", "Yes, Pan 40."],
  ["doctor", "Yes, change it."],
  ["doctor", "Advise CBC and Dengue NS1 test."],
  ["doctor", "Done parchi."],
];

const CONSULT_B: Step[] = [
  ["doctor", "ParchiFlow, new patient."],
  ["doctor", "What brings you here today?"],
  ["patient", "डॉक्टर, मला दोन दिवसांपासून घसा दुखतो आणि खोकला आहे."],
  ["doctor", "Any fever? Any breathlessness?"],
  ["patient", "थोडा ताप आहे."],
  ["doctor", "Write parchi."],
  [
    "doctor",
    "Diagnosis pharyngitis. Tab Azithro 500 OD for 3 days after food. Tab Levocet 5 HS for 5 days.",
  ],
  ["doctor", "Azithromycin."],
  ["doctor", "Delete line 2."],
  ["doctor", "Override because tonsils have pus."],
  ["doctor", "Done parchi."],
];

interface Played {
  snaps: WorkflowState[];
  said: string[];
  interpreted: string[];
  translatedPatient: string[];
}

function play(steps: Step[], start?: WorkflowState): Played {
  let now = 3_000_000;
  let state = start ?? workflowReducer(createInitialState(), { type: "NEW_PATIENT", now });
  if (!start) {
    state = workflowReducer(state, {
      type: "SET_PATIENT",
      patch: { name: "Sunita Patil", age: 68, sex: "F", weightKg: 58 },
    });
    state = workflowReducer(state, { type: "SET_LANG_MODE", mode: "manual", lang: "mr-IN" });
  }
  const out: Played = { snaps: [], said: [], interpreted: [], translatedPatient: [] };
  steps.forEach(([turn, text], i) => {
    now += 4000;
    if (state.effects.length > 0) {
      out.said.push(...state.effects.flatMap((e) => (e.type === "speak" ? [e.text] : [])));
      state = workflowReducer(state, { type: "ACK_EFFECTS", ids: state.effects.map((e) => e.id) });
    }
    if (state.askedEffectId && state.answerOpenAt === null) {
      state = workflowReducer(state, {
        type: "ANSWER_WINDOW_OPEN",
        effectId: state.askedEffectId,
        now,
      });
    }
    const patientLang = state.patient.lang;
    const interpreterActive = state.stage === "LISTENING" && patientLang !== "en-IN";
    let line: TranscriptLine;
    if (interpreterActive) {
      const lang: LangCode = turn === "doctor" ? "en-IN" : patientLang;
      line = { id: `li${i}`, speaker: turn, text, lang, ts: now };
      if (turn === "doctor" && shouldInterpretDoctor({ text, patientLang, stage: state.stage }))
        out.interpreted.push(text);
      if (turn === "patient" && shouldTranslatePatient({ text, lang }))
        out.translatedPatient.push(text);
      state = workflowReducer(state, {
        type: "UTTERANCE",
        line,
        source: "mic",
        speakerFixed: true,
      });
    } else {
      line = { id: `li${i}`, speaker: "doctor", text, lang: patientLang, ts: now };
      state = workflowReducer(state, { type: "UTTERANCE", line, source: "mic" });
    }
    out.snaps.push(state);
  });
  out.said.push(...state.effects.flatMap((e) => (e.type === "speak" ? [e.text] : [])));
  return out;
}

describe("live interpreter, Marathi patient + English doctor (docs/live-interpreter-marathi.md)", () => {
  const a = play(CONSULT_A);
  const lastA = a.snaps.at(-1)!;
  const b = play(CONSULT_B, lastA);
  const lastB = b.snaps.at(-1)!;

  it("A: interprets the three English questions and translates the three Marathi answers", () => {
    expect(a.interpreted).toEqual([CONSULT_A[0]![1], CONSULT_A[2]![1], CONSULT_A[4]![1]]);
    expect(a.translatedPatient).toHaveLength(3);
    expect(lastA.transcript.map((l) => l.speaker[0]).join("")).toBe("dpdpdpdddddd");
  });

  it("A: Marathi symptoms + English asks drive dengue and tick the nudges", () => {
    const s = a.snaps[5]!;
    expect(s.symptoms.find((x) => x.key === "fever")?.durationDays).toBe(4);
    expect(s.symptoms.map((x) => x.key)).toEqual(
      expect.arrayContaining(["myalgia", "headache", "retro_orbital"]),
    );
    expect(s.symptoms.some((x) => x.key === "bleeding" || x.key === "rash")).toBe(false);
    const asked = s.nudges.filter((n) => n.asked).map((n) => n.id);
    expect(asked).toEqual(
      expect.arrayContaining(["dengue.retro_orbital", "dengue.bleeding", "dengue.rash"]),
    );
  });

  it("A: misheard Panto, Ibuprofen swapped, labs, synced in Marathi", () => {
    expect(a.said).toEqual([
      "Doctor, I may have misheard line 2. Did you mean Pan 40 or Pan-D 40?",
      "Doctor, Ibuprofen may worsen bleeding in suspected dengue. Shall I replace it with Paracetamol 650?",
      "Swapped. Paracetamol 650, three times a day.",
      "Prescription synced. Family instructions are ready in Marathi.",
    ]);
    expect(lastA.rows.map((r) => r.brand)).toEqual(["Dolo 650", "Pan 40"]);
    expect(lastA.stage).toBe("COMMITTED");
  });

  it("B: voice new patient keeps मराठी; look-alike, delete, override; commands never interpreted", () => {
    expect(b.interpreted).toEqual([
      "What brings you here today?",
      "Any fever? Any breathlessness?",
    ]);
    expect(b.snaps[4]!.symptoms.map((x) => x.key)).toEqual(
      expect.arrayContaining(["sore_throat", "cough", "fever"]),
    );
    expect(b.said.slice(1)).toEqual([
      "Doctor, did you mean Azithromycin 500mg or Erythromycin?",
      "Deleted line 2.",
      "Understood. Azithromycin stays; your reason is logged.",
      "Prescription synced. Family instructions are ready in Marathi.",
    ]);
    expect(lastB.rows.map((r) => r.brand)).toEqual(["Azithral 500"]);
    expect(lastB.patient.lang).toBe("mr-IN");
    expect(lastB.stage).toBe("COMMITTED");
  });
});
