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

  it("fires a command split across a final ('write') and an interim ('parchi') exactly once", () => {
    const t = createEarlyCommandTracker();
    expect(t.onFinal("write", 0)).toBe("write");
    expect(t.onInterim("parchi", 400)).toBe("start_dictation");
    expect(t.onInterim("parchi", 500)).toBeNull();
    // The matching final ("parchi") is the second half of the same command.
    expect(t.onFinal("parchi", 900)).toBeNull();
  });

  it("fires 'done parchi' split across chunks", () => {
    const t = createEarlyCommandTracker();
    t.onFinal("done", 0);
    expect(t.onInterim("parchi", 300)).toBe("done");
    expect(t.onFinal("parchi", 800)).toBeNull();
  });

  it("does not replay an old command on later interims", () => {
    const t = createEarlyCommandTracker();
    expect(t.onInterim("write parchi", 0)).toBe("start_dictation");
    expect(t.onFinal("write parchi", 800)).toBeNull();
    expect(t.onInterim("diagnosis", 1000)).toBeNull();
    expect(t.onInterim("diagnosis acute", 1100)).toBeNull();
    // A command that was already a final is not stitched to a later interim.
    const u = createEarlyCommandTracker();
    expect(u.onFinal("write parchi", 0)).toBe("write parchi");
    expect(u.onInterim("diagnosis", 200)).toBeNull();
    expect(u.onInterim("parchi", 300)).toBeNull();
  });

  it("expires the tail after 1.5 s", () => {
    const t = createEarlyCommandTracker();
    t.onFinal("write", 0);
    expect(t.onInterim("parchi", 1600)).toBeNull();
    const u = createEarlyCommandTracker();
    u.onFinal("write", 0);
    expect(u.onInterim("parchi", 1400)).toBe("start_dictation");
  });
});
