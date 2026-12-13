import { describe, expect, it } from "vitest";
import { vitalsFor, vitalsLine } from "../vitals";

describe("compounder vitals (display-only)", () => {
  it("maps presets by age", () => {
    expect(vitalsLine(vitalsFor({ age: 34 }))).toBe(
      "Token #14 · BP 118/76 · Ht 172 cm · Wt 68 kg · Temp 101.4°F",
    );
    expect(vitalsLine(vitalsFor({ age: 6 }))).toBe(
      "Token #15 · BP — · Ht 112 cm · Wt 18 kg · Temp 100.8°F",
    );
    expect(vitalsLine(vitalsFor({ age: 68 }))).toBe(
      "Token #16 · BP 138/84 · Ht 165 cm · Wt 64 kg · Temp 98.6°F",
    );
  });
});

describe("vitalsFor uses the patient's weight", () => {
  it("shows toddler values under 3 and the recorded weight", () => {
    const v = vitalsFor({ age: 1, weightKg: 11 });
    expect(v.heightCm).toBe(80);
    expect(v.weightKg).toBe(11);
    expect(vitalsFor({ age: 6, weightKg: 18 }).weightKg).toBe(18);
    expect(vitalsFor({ age: 34, weightKg: 82 }).weightKg).toBe(82);
  });
});
