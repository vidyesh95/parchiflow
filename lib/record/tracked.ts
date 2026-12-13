import type { WorkflowAction, WorkflowState } from "@/lib/workflow/types";

export interface Transition {
  /** Monotonic, derived purely from the previous tracked state. */
  seq: number;
  action: WorkflowAction;
  prev: WorkflowState;
  next: WorkflowState;
}

export interface Tracked {
  wf: WorkflowState;
  seq: number;
  /** The most recent transitions (bounded); consumers drain by `seq`. */
  log: Transition[];
}

const LOG_CAP = 32;
/** Actions that never produce record events: not worth carrying in the log. */
const UNLOGGED = new Set<WorkflowAction["type"]>([
  "INTERIM",
  "ACK_EFFECTS",
  "SET_ENGINE",
  "SET_LANG_MODE",
  "ATTACH_TRANSLATION",
]);

export function initTracked(init: () => WorkflowState): Tracked {
  return { wf: init(), seq: 0, log: [] };
}

/**
 * Wraps a pure reducer so each state change carries its own (action, prev, next)
 * with it. Staying a pure function of (state, action) means React's StrictMode
 * double invocation cannot double-log: whichever invocation React keeps, the
 * log and the workflow state it describes come from that same invocation.
 */
export function trackReducer(
  reducer: (s: WorkflowState, a: WorkflowAction) => WorkflowState,
): (t: Tracked, a: WorkflowAction) => Tracked {
  return (t, action) => {
    const next = reducer(t.wf, action);
    if (next === t.wf) return t; // no-op (e.g. TICK before the deadline): no re-render, no log
    if (UNLOGGED.has(action.type)) return { ...t, wf: next };
    const seq = t.seq + 1;
    return { wf: next, seq, log: [...t.log, { seq, action, prev: t.wf, next }].slice(-LOG_CAP) };
  };
}
