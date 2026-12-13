import { describe, expect, it } from "vitest";
import { workflowReducer } from "@/lib/workflow/reducer";
import { createInitialState } from "@/lib/workflow/initial";
import { initTracked, trackReducer } from "../tracked";

const reduce = trackReducer(workflowReducer);

describe("trackReducer", () => {
  it("logs each real transition once with matching prev/next, skips no-ops", () => {
    let t = initTracked(createInitialState);
    t = reduce(t, { type: "TICK", now: 1 });
    expect(t.log).toHaveLength(0);
    t = reduce(t, { type: "START_CONSULT", now: 5 });
    expect(t.seq).toBe(1);
    expect(t.log[0]!.next).toBe(t.wf);
    expect(t.log[0]!.prev.stage).toBe("IDLE");
    t = reduce(t, { type: "INTERIM", text: "hi", now: 6 });
    expect(t.log).toHaveLength(1);
    expect(t.seq).toBe(1);
  });

  it("is pure: re-running the same (state, action) yields the same seq (StrictMode double invoke)", () => {
    const t0 = initTracked(createInitialState);
    const a = reduce(t0, { type: "START_CONSULT", now: 5 });
    const b = reduce(t0, { type: "START_CONSULT", now: 5 });
    expect(a.seq).toBe(b.seq);
    expect(a.log.map((l) => l.seq)).toEqual(b.log.map((l) => l.seq));
  });

  it("bounds the log", () => {
    let t = initTracked(createInitialState);
    t = reduce(t, { type: "START_CONSULT", now: 5 });
    for (let i = 0; i < 100; i++)
      t = reduce(t, { type: "SET_PATIENT", patch: { age: i }, now: 6 + i });
    expect(t.log.length).toBeLessThanOrEqual(32);
    expect(t.log[t.log.length - 1]!.seq).toBe(t.seq);
  });
});
