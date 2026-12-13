import { describe, expect, it } from "vitest";
import { otherTurn, shouldInterpretDoctor, shouldTranslatePatient } from "../policy";

const base = { patientLang: "hi-IN", stage: "LISTENING" } as const;

describe("shouldInterpretDoctor", () => {
  it("interprets an English question for a Hindi patient", () => {
    expect(shouldInterpretDoctor({ ...base, text: "Do you have fever since how many days?" })).toBe(
      true,
    );
    expect(shouldInterpretDoctor({ ...base, text: "Any chest pain?" })).toBe(true);
    expect(
      shouldInterpretDoctor({
        patientLang: "ta-IN",
        stage: "LISTENING",
        text: "Are you allergic to any medicine?",
      }),
    ).toBe(true);
  });

  it("does not re-speak a doctor already speaking the patient's language (Hinglish)", () => {
    expect(shouldInterpretDoctor({ ...base, text: "Kya bukhar hai aapko?" })).toBe(false);
    expect(shouldInterpretDoctor({ ...base, text: "आपको बुखार कब से है?" })).toBe(false);
  });

  it("skips voice commands", () => {
    expect(shouldInterpretDoctor({ ...base, text: "Write parchi" })).toBe(false);
    expect(shouldInterpretDoctor({ ...base, text: "naya patient" })).toBe(false);
    expect(shouldInterpretDoctor({ ...base, text: "Done parchi" })).toBe(false);
  });

  it("skips implicit prescription lines", () => {
    expect(shouldInterpretDoctor({ ...base, text: "Tab Azithromycin 500 OD for 3 days" })).toBe(
      false,
    );
  });

  it("skips English patients, one-word utterances and any non-LISTENING stage", () => {
    expect(
      shouldInterpretDoctor({ patientLang: "en-IN", stage: "LISTENING", text: "Any chest pain?" }),
    ).toBe(false);
    expect(shouldInterpretDoctor({ ...base, text: "Fever?" })).toBe(false);
    expect(shouldInterpretDoctor({ ...base, text: "" })).toBe(false);
    for (const stage of [
      "IDLE",
      "DICTATING",
      "COUNTDOWN",
      "REVIEW",
      "SAFETY_HOLD",
      "COMMITTED",
    ] as const) {
      expect(shouldInterpretDoctor({ patientLang: "hi-IN", stage, text: "Any chest pain?" })).toBe(
        false,
      );
    }
  });
});

describe("shouldTranslatePatient", () => {
  it("translates non-English, non-empty lines only", () => {
    expect(shouldTranslatePatient({ text: "मुझे बुखार है", lang: "hi-IN" })).toBe(true);
    expect(shouldTranslatePatient({ text: "I have fever", lang: "en-IN" })).toBe(false);
    expect(shouldTranslatePatient({ text: "   ", lang: "hi-IN" })).toBe(false);
  });
});

describe("otherTurn", () => {
  it("flips", () => {
    expect(otherTurn("doctor")).toBe("patient");
    expect(otherTurn("patient")).toBe("doctor");
  });

  it("a medicine named on its own is an order, never re-spoken to the patient", () => {
    for (const text of ["Azithromycin 500", "Cetirizine 10 mg", "Pan 40 before breakfast"]) {
      expect(shouldInterpretDoctor({ text, patientLang: "hi-IN", stage: "LISTENING" })).toBe(false);
    }
    expect(
      shouldInterpretDoctor({
        text: "Are you taking Dolo 650?",
        patientLang: "hi-IN",
        stage: "LISTENING",
      }),
    ).toBe(true);
  });
});
