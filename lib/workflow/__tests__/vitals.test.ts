import { describe, expect, it } from "vitest";
import { vitalsFor, vitalsLine } from "../vitals";

describe("compounder vitals (display-only)", () => {
  it("maps presets by age", () => {
    expect(vitalsLine(vitalsFor({ age: 34 }))).toBe("Token #14 · BP 118/76 · Ht 172 cm · Wt 68 kg · Temp 101.4°F");
    expect(vitalsLine(vitalsFor({ age: 6 }))).toBe("Token #15 · BP — · Ht 112 cm · Wt 18 kg · Temp 100.8°F");
    expect(vitalsLine(vitalsFor({ age: 68 }))).toBe("Token #16 · BP 138/84 · Ht 165 cm · Wt 64 kg · Temp 98.6°F");
  });
});
