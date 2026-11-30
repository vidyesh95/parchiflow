import { describe, expect, it } from "vitest";
import { createEarlyCommandTracker } from "@/lib/workflow/early-command";

describe("early command tracker (interim results)", () => {
  it("fires 'write parchi' from interim and drops the duplicate final", () => {
    const t = createEarlyCommandTracker();
    expect(t.onInterim("write", 0)).toBeNull();
    expect(t.onInterim("write parchi", 100)).toBe("start_dictation");
    // Further interims of the same utterance do not re-fire.
    expect(t.onInterim("write parchi", 200)).toBeNull();
    expect(t.onFinal("Write parchi.", 1200)).toBeNull();
  });

  it("fires on mid-sentence and fuzzy spellings when the command is the latest words", () => {
    const t = createEarlyCommandTracker();
    expect(t.onInterim("did you lift something heavy right purchi", 0)).toBe("start_dictation");
    expect(t.onFinal("did you lift something heavy right purchi", 900)).toBeNull();
  });

  it("keeps dictation that follows the command in the final result", () => {
    const t = createEarlyCommandTracker();
    expect(t.onInterim("write parchi", 0)).toBe("start_dictation");
    expect(t.onFinal("write parchi diagnosis acute bronchitis", 1500)).toBe(
      "write parchi diagnosis acute bronchitis",
    );
  });

  it("does not fire when the interim already carries dictation after the command", () => {
    const t = createEarlyCommandTracker();
    expect(t.onInterim("write parchi diagnosis acute", 0)).toBeNull();
    expect(t.onFinal("write parchi diagnosis acute bronchitis", 800)).toBe(
      "write parchi diagnosis acute bronchitis",
    );
  });

  it("fires 'done parchi' only as a short phrase", () => {
    const t = createEarlyCommandTracker();
    expect(t.onInterim("done parchi", 0)).toBe("done");
    expect(t.onFinal("Done parchi.", 700)).toBeNull();
    const u = createEarlyCommandTracker();
    expect(u.onInterim("tab dolo 650 tds for 3 days", 0)).toBeNull();
  });

  it("passes ordinary finals through and expires stale fires", () => {
    const t = createEarlyCommandTracker();
    expect(t.onFinal("Tab Zerodol-P BD for 5 days", 0)).toBe("Tab Zerodol-P BD for 5 days");
    expect(t.onInterim("write parchi", 0)).toBe("start_dictation");
    // A final long after the fire is new speech, not the duplicate.
    expect(t.onFinal("write parchi", 10_000)).toBe("write parchi");
  });
});
