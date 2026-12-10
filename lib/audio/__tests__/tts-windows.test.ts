import { describe, expect, it } from "vitest";
import { ECHO_TAIL_MS, pushWindow, windowsOverlap, type SpeakWindow } from "@/lib/audio/tts";

describe("tts speak windows", () => {
  const w: SpeakWindow[] = [{ start: 1000, end: 3000 }];

  it("flags a start inside the window", () => {
    expect(windowsOverlap(w, null, 2000)).toBe(true);
  });

  it("flags a start inside the echo tail, not beyond it", () => {
    expect(windowsOverlap(w, null, 3000 + ECHO_TAIL_MS - 1)).toBe(true);
    expect(windowsOverlap(w, null, 3000 + ECHO_TAIL_MS + 1)).toBe(false);
  });

  it("does not flag speech that ended before the window started", () => {
    expect(windowsOverlap(w, null, 200, 900)).toBe(false);
    expect(windowsOverlap(w, null, 200, 1100)).toBe(true);
  });

  it("treats a still-playing window as open-ended", () => {
    expect(windowsOverlap([], 5000, 9000)).toBe(true);
    expect(windowsOverlap([], 5000, 4000)).toBe(false);
  });

  it("keeps only the most recent windows", () => {
    const list: SpeakWindow[] = [];
    for (let i = 0; i < 20; i++) pushWindow(list, { start: i * 10, end: i * 10 + 5 }, 5);
    expect(list).toHaveLength(5);
    expect(list[0]!.start).toBe(150);
  });

  it("uses a 400 ms echo tail", () => {
    expect(ECHO_TAIL_MS).toBe(400);
  });
});
