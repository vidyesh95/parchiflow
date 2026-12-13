import { describe, expect, it } from "vitest";
import { SCENARIOS } from "@/data/scenarios";
import { detectLang } from "../lang-detect";

describe("detectLang", () => {
  it("detects every patient line in the scenarios as the scenario's language", () => {
    for (const s of SCENARIOS) {
      for (const l of s.lines) {
        if (l.noise || l.speaker !== "patient" || l.lang === "en-IN") continue;
        expect(`${s.id}: ${l.text} => ${detectLang(l.text).lang}`).toBe(
          `${s.id}: ${l.text} => ${l.lang}`,
        );
      }
    }
  });

  it("detects English doctor lines and commands as en-IN", () => {
    expect(detectLang("ParchiFlow, naya patient").lang).toBe("en-IN");
    expect(detectLang("Write parchi.").lang).toBe("en-IN");
    expect(detectLang("Done parchi").lang).toBe("en-IN");
    expect(detectLang("Line 2 hatao").lang).toBe("en-IN");
    expect(detectLang("Azithromycin 500").lang).toBe("en-IN");
    expect(detectLang("Koi bukhar? Saans phoolna?").lang).toBe("en-IN");
    expect(detectLang("Koi ulti ya pet dard? BP check kiya?").lang).toBe("en-IN");
    // doctor dictation lines in the scenarios stay en-IN (Rx dictation is English)
    const rx = SCENARIOS.flatMap((s) => s.lines).filter(
      (l) =>
        !l.noise &&
        l.speaker === "doctor" &&
        /^(Diagnosis|Prescription|Tab |Azithromycin|Line|Done|Write|ParchiFlow)/.test(l.text),
    );
    expect(rx.length).toBeGreaterThan(5);
    expect(rx.map((l) => detectLang(l.text).lang)).toEqual(rx.map(() => "en-IN"));
  });

  it("handles mixed and short utterances", () => {
    expect(detectLang("Doctor mala tap aahe").lang).toBe("mr-IN");
    expect(detectLang("mujhe bukhar hai").lang).toBe("hi-IN");
    expect(detectLang("Any vomiting? BP checked?").lang).toBe("en-IN");
    expect(detectLang("").lang).toBe("en-IN");
  });

  it("detects Devanagari text, Marathi markers beating shared ones", () => {
    expect(detectLang("मला ताप आहे आणि अंग दुखतंय").lang).toBe("mr-IN");
    expect(detectLang("मुझे तीन दिन से बुखार है").lang).toBe("hi-IN");
    expect(detectLang("बुखार").lang).toBe("hi-IN");
    expect(detectLang("mala nahi mahit").lang).toBe("mr-IN");
  });
});
