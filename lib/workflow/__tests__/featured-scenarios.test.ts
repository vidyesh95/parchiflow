import { describe, expect, it } from "vitest";
import { SCENARIOS } from "@/data/scenarios";

describe("featured simulator scenarios", () => {
  it("exactly three are featured, in the intended order", () => {
    expect(SCENARIOS.filter((s) => s.featured).map((s) => s.id)).toEqual([
      "ramesh-stage",
      "child-mother",
      "marathi-clinic",
    ]);
  });

  it("five language demos sit under More, in order, none featured", () => {
    const more = SCENARIOS.filter((s) => s.more);
    expect(more.map((s) => s.id)).toEqual([
      "kannada-dengue",
      "tamil-child",
      "telugu-throat",
      "gujarati-allergy",
      "malayalam-diabetic",
    ]);
    expect(more.every((s) => !s.featured)).toBe(true);
    expect(more.map((s) => s.patient.lang)).toEqual(["kn-IN", "ta-IN", "te-IN", "gu-IN", "ml-IN"]);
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
});
