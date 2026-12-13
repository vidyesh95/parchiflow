import type { RecordEvent, RecordSource, SecondOpinionFinding } from "@/lib/contracts";
import type { PrescriptionRow, SafetyFlag } from "@/lib/clinical/types";
import { allFlags, resolveByVoice } from "@/lib/clinical";
import type { InputSource, WorkflowAction, WorkflowState } from "@/lib/workflow/types";

export type DerivedEvent = Pick<RecordEvent, "type" | "source" | "data" | "at">;

const INPUT_TO_SOURCE: Record<InputSource, RecordSource> = {
  mic: "voice",
  hotkey: "hotkey",
  simulator: "simulator",
  text: "text",
};

export function recordSourceFor(input: InputSource): RecordSource {
  return INPUT_TO_SOURCE[input];
}

/** Actions may carry an explicit source (UI wrappers); otherwise a UI dispatch is a tap. */
function actionSource(action: WorkflowAction): RecordSource {
  const carried = (action as { source?: unknown }).source;
  if (typeof carried === "string") {
    if (carried in INPUT_TO_SOURCE) return INPUT_TO_SOURCE[carried as InputSource];
    if (["voice", "hotkey", "tap", "simulator", "text", "system"].includes(carried)) {
      return carried as RecordSource;
    }
  }
  switch (action.type) {
    case "TICK":
    case "APPLY_LLM":
    case "FILTERED":
    case "INTERIM":
    case "ACK_EFFECTS":
    case "SET_ENGINE":
    case "ATTACH_TRANSLATION":
      return "system";
    default:
      return "tap";
  }
}

function actionAt(action: WorkflowAction, fallback: number): number {
  if (action.type === "UTTERANCE" || action.type === "FILTERED") return action.line.ts;
  const now = (action as { now?: unknown }).now;
  return typeof now === "number" && Number.isFinite(now) ? now : fallback;
}

/** JSON-safe: drops undefined, maps non-finite numbers to null. */
function clean(v: unknown): unknown {
  if (v === undefined) return undefined;
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (Array.isArray(v)) return v.map((x) => (x === undefined ? null : clean(x)));
  if (v && typeof v === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, val] of Object.entries(v)) {
      const c = clean(val);
      if (c !== undefined) out[k] = c;
    }
    return out;
  }
  return v;
}

const data = (v: Record<string, unknown>) => clean(v) as Record<string, unknown>;

function rowSummary(r: PrescriptionRow) {
  return {
    rowId: r.id,
    line: r.line,
    brand: r.brand,
    strengthMg: r.strengthMg,
    frequency: r.frequency,
    durationDays: r.durationDays,
  };
}

function flagsById(rows: PrescriptionRow[]): Map<string, SafetyFlag> {
  const m = new Map<string, SafetyFlag>();
  for (const f of allFlags(rows)) m.set(f.id, f);
  return m;
}

function findingsOf(s: WorkflowState): SecondOpinionFinding[] {
  const f = (s as { findings?: unknown }).findings;
  return Array.isArray(f) ? (f as SecondOpinionFinding[]) : [];
}

/**
 * Turns one reducer transition into record events. Pure: same inputs, same
 * output. `fallbackAt` stamps actions that carry no time of their own.
 */
export function deriveRecordEvents(
  action: WorkflowAction,
  prev: WorkflowState,
  next: WorkflowState,
  fallbackAt = 0,
): DerivedEvent[] {
  if (
    action.type === "ACK_EFFECTS" ||
    action.type === "INTERIM" ||
    action.type === "SET_ENGINE" ||
    action.type === "ATTACH_TRANSLATION"
  ) {
    return [];
  }

  const out: DerivedEvent[] = [];
  const src = actionSource(action);
  const at = actionAt(action, fallbackAt);
  const push = (
    type: RecordEvent["type"],
    source: RecordSource,
    d: Record<string, unknown>,
    when = at,
  ) => out.push({ type, source, at: when, data: data(d) });

  const consultChanged =
    next.consultStartedAt !== null && next.consultStartedAt !== prev.consultStartedAt;
  if (consultChanged) {
    push("consult_started", src, { startedAt: next.consultStartedAt }, next.consultStartedAt!);
  } else if (next.consultStartedAt === null) {
    return []; // nothing is being recorded outside a consult
  }

  // A restarted consult diffs against an empty baseline, not the old consult.
  const baseRows: PrescriptionRow[] = consultChanged ? [] : prev.rows;
  const baseStage = consultChanged ? "IDLE" : prev.stage;

  // transcript
  if (action.type === "UTTERANCE" || action.type === "FILTERED") {
    const stored = next.transcript.find((l) => l.id === action.line.id);
    const line = action.type === "UTTERANCE" ? (stored ?? action.line) : action.line;
    push("transcript", src, {
      lineId: line.id,
      speaker: line.speaker,
      text: line.text,
      lang: line.lang,
      source: action.type === "UTTERANCE" ? action.source : "mic",
      filtered: action.type === "FILTERED" ? (action.line.filtered ?? "noise-gate") : undefined,
    });
  }

  // command: leaving conversation for dictation ("write parchi" / reopen), or entering REVIEW
  if (next.stage !== baseStage) {
    const fromConversation =
      baseStage === "IDLE" || baseStage === "LISTENING" || baseStage === "COMMITTED";
    const inDictation =
      next.stage === "DICTATING" ||
      next.stage === "COUNTDOWN" ||
      next.stage === "REVIEW" ||
      next.stage === "SAFETY_HOLD";
    if (fromConversation && inDictation) {
      const command = action.type === "REOPEN" ? "reopen" : (next.lastCommand ?? "write parchi");
      push("command", src, { command, from: baseStage, to: next.stage });
    } else if (next.stage === "REVIEW") {
      const command = action.type === "TICK" ? "silence" : (next.lastCommand ?? "review");
      push("command", src, { command, from: baseStage, to: next.stage });
    }
  }

  // flag_resolved: explicit tap, a spoken answer in SAFETY_HOLD, or a flag cleared by an edit
  const prevFlags = flagsById(baseRows);
  const nextFlags = flagsById(next.rows);
  const nextRowIds = new Set(next.rows.map((r) => r.id));
  let explicit: { flagId: string; optionIndex: number } | null = null;
  if (action.type === "RESOLVE_FLAG") {
    explicit = { flagId: action.flagId, optionIndex: action.optionIndex };
  } else if (action.type === "UTTERANCE" && baseStage === "SAFETY_HOLD") {
    const r = resolveByVoice(action.line.text, allFlags(baseRows));
    // Only trust the voice match if the reducer actually cleared that flag.
    if (r && !nextFlags.has(r.flagId)) explicit = r;
  }
  for (const [flagId, flag] of prevFlags) {
    if (nextFlags.has(flagId)) continue;
    if (explicit && explicit.flagId === flagId) {
      const opt = flag.options[explicit.optionIndex];
      push("flag_resolved", src, {
        flagId,
        kind: flag.kind,
        rowId: flag.rowId,
        optionIndex: explicit.optionIndex,
        option: opt?.label ?? null,
        action: opt?.action ?? null,
      });
    } else if (nextRowIds.has(flag.rowId)) {
      push("flag_resolved", "system", {
        flagId,
        kind: flag.kind,
        rowId: flag.rowId,
        optionIndex: -1,
        option: "cleared by edit",
        action: null,
      });
    }
  }

  // rows
  const prevRowIds = new Set(baseRows.map((r) => r.id));
  for (const r of baseRows) if (!nextRowIds.has(r.id)) push("row_deleted", src, rowSummary(r));
  for (const r of next.rows) if (!prevRowIds.has(r.id)) push("row_added", src, rowSummary(r));

  // flag_shown
  for (const [flagId, flag] of nextFlags) {
    if (prevFlags.has(flagId)) continue;
    push("flag_shown", "system", {
      flagId,
      kind: flag.kind,
      rowId: flag.rowId,
      message: flag.message,
    });
  }

  // Second Opinion findings (state.findings is optional until that track lands)
  const prevFindings = new Map(
    findingsOf(consultChanged ? ({ findings: [] } as unknown as WorkflowState) : prev).map((f) => [
      f.id,
      f,
    ]),
  );
  for (const f of findingsOf(next)) {
    const before = prevFindings.get(f.id);
    const base = { findingId: f.id, ruleId: f.ruleId, severity: f.severity, title: f.title };
    if (!before) {
      push("finding_shown", "system", { ...base, suggestion: f.suggestion, source: f.source });
    }
    const was = before?.status ?? "open";
    if (f.status !== was) {
      const when = f.resolvedAt ?? at;
      if (f.status === "accepted") push("finding_accepted", src, base, when);
      else if (f.status === "overridden")
        push("finding_overridden", src, { ...base, reason: f.overrideReason ?? null }, when);
    }
  }

  // committed
  if (next.stage === "COMMITTED" && baseStage !== "COMMITTED") {
    push(
      "committed",
      src,
      {
        committedAt: next.committedAt,
        rowCount: next.rows.length,
        rows: next.rows.map(rowSummary),
        labs: next.labs.map((l) => l.name),
      },
      next.committedAt ?? at,
    );
  }

  return out;
}
