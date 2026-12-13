import { describe, expect, it } from "vitest";
import { SCENARIOS } from "@/data/scenarios";
import { detectLang } from "@/lib/clinical/lang-detect";

describe("featured simulator scenarios", () => {
  it("exactly three are featured, in the intended order", () => {
    expect(SCENARIOS.filter((s) => s.featured).map((s) => s.id)).toEqual([
      "ramesh-stage",
      "child-mother",
      "marathi-clinic",
    ]);
  });

  it("six demos sit under More (English first), in order, none featured", () => {
    const more = SCENARIOS.filter((s) => s.more);
    expect(more.map((s) => s.id)).toEqual([
      "english-throat",
      "kannada-dengue",
      "tamil-child",
      "telugu-throat",
      "gujarati-allergy",
      "malayalam-diabetic",
    ]);
    expect(more.every((s) => !s.featured)).toBe(true);
    expect(more.map((s) => s.patient.lang)).toEqual([
      "en-IN",
      "kn-IN",
      "ta-IN",
      "te-IN",
      "gu-IN",
      "ml-IN",
    ]);
  });

  it("keeps the fixture scenarios (not featured)", () => {
    for (const id of ["fever-hinglish", "gastric-marathi", "noisy-lasa"]) {
      const s = SCENARIOS.find((x) => x.id === id);
      expect(s).toBeDefined();
      expect(s!.featured).toBeFalsy();
    }
  });

  it("every scenario ends with the doctor's Done parchi", () => {
    for (const s of SCENARIOS) {
      expect(s.lines.at(-1)).toMatchObject({ speaker: "doctor", text: "Done parchi" });
    }
  });

  it("interpreter: every non-English patient line has English, every doctor question is English with its translation", () => {
    const SCRIPT: Record<string, RegExp> = {
      "hi-IN": /[\u0900-\u097F]/,
      "mr-IN": /[\u0900-\u097F]/,
      "kn-IN": /[\u0C80-\u0CFF]/,
      "ta-IN": /[\u0B80-\u0BFF]/,
      "te-IN": /[\u0C00-\u0C7F]/,
      "gu-IN": /[\u0A80-\u0AFF]/,
      "ml-IN": /[\u0D00-\u0D7F]/,
    };
    for (const s of SCENARIOS.filter((x) => x.featured || x.more)) {
      const spoken = s.lines.filter((l) => !l.noise);
      const nonEnglishPatientLines =
        s.patient.lang === "en-IN" ? [] : spoken.filter((l) => l.speaker === "patient");
      for (const l of nonEnglishPatientLines) expect(l.en, `${s.id}: ${l.text}`).toBeTruthy();
      for (const l of spoken) {
        const interp = l.interp;
        if (!interp) continue;
        expect(l.speaker).toBe("doctor");
        expect(detectLang(l.text).lang, `${s.id}: ${l.text}`).toBe("en-IN");
        expect(SCRIPT[s.patient.lang]!.test(interp), `${s.id}: ${interp}`).toBe(true);
      }
      // A non-English consult interprets at least one doctor question.
      expect(s.patient.lang === "en-IN" || spoken.some((l) => l.interp), s.id).toBe(true);
    }
  });
});
