import { describe, expect, it } from "vitest";
import { NoiseGate } from "../noise-gate";

describe("NoiseGate", () => {
  it("reports -100 when empty and stays closed", () => {
    const g = new NoiseGate();
    expect(g.peakDb(0)).toBe(-100);
    expect(g.isOpen(-50, 0)).toBe(false);
  });

  it("tracks the rolling peak", () => {
    const g = new NoiseGate(800);
    g.push(-60, 0);
    g.push(-30, 100);
    g.push(-55, 200);
    expect(g.peakDb(200)).toBe(-30);
    expect(g.isOpen(-40, 200)).toBe(true);
    expect(g.isOpen(-20, 200)).toBe(false);
  });

  it("drops samples older than the window", () => {
    const g = new NoiseGate(800);
    g.push(-20, 0);
    g.push(-70, 500);
    expect(g.peakDb(700)).toBe(-20);
    expect(g.peakDb(1000)).toBe(-70);
    expect(g.isOpen(-50, 1000)).toBe(false);
  });

  it("closes once everything has aged out", () => {
    const g = new NoiseGate(800);
    g.push(-10, 0);
    expect(g.isOpen(-40, 2000)).toBe(false);
  });
});
