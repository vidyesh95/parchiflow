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

describe("NoiseGate utterance window", () => {
  it("passes speech whose final result arrives after a trailing silence", () => {
    const g = new NoiseGate(800);
    // Spoken at -28 dB from t=0..1500, then silence (-70 dB) until the final result at t=2600.
    for (let t = 0; t <= 1500; t += 50) g.push(-28, t);
    for (let t = 1550; t <= 2600; t += 50) g.push(-70, t);
    expect(g.isOpen(-45, 2600)).toBe(false); // old trailing-window check: wrongly closed
    expect(g.isOpenSince(-45, -500, 2600)).toBe(true); // whole-utterance check: open
  });

  it("still filters genuinely faint background speech", () => {
    const g = new NoiseGate(800);
    for (let t = 0; t <= 2000; t += 50) g.push(-58, t);
    expect(g.isOpenSince(-45, 0, 2000)).toBe(false);
  });

  it("retains samples long enough for long utterances but drops very old ones", () => {
    const g = new NoiseGate(800, 15_000);
    g.push(-20, 0);
    for (let t = 50; t <= 10_000; t += 50) g.push(-70, t);
    expect(g.peakSince(0, 10_000)).toBe(-20);
    for (let t = 10_050; t <= 20_000; t += 50) g.push(-70, t);
    expect(g.peakSince(0, 20_000)).toBe(-70);
  });
});

describe("NoiseGate adaptive pass", () => {
  it("passes quiet-mic speech that stands well above the room background", () => {
    const g = new NoiseGate(800);
    for (let t = 0; t <= 5000; t += 50) g.push(-74, t); // quiet room
    for (let t = 5050; t <= 6500; t += 50) g.push(-58, t); // doctor on a quiet laptop mic
    expect(g.passes(g.peakSince(5000, 6500), -45, 6500)).toBe(true);
  });

  it("filters chatter that barely rises above a noisy background", () => {
    const g = new NoiseGate(800);
    for (let t = 0; t <= 5000; t += 50) g.push(-66, t); // fan + crowd
    for (let t = 5050; t <= 6500; t += 50) g.push(-62, t); // distant chatter
    expect(g.passes(g.peakSince(5000, 6500), -60, 6500)).toBe(false);
  });
});
