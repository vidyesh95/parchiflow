import { describe, expect, it } from "vitest";
import { workflowReducer } from "@/lib/workflow/reducer";
import { createInitialState } from "@/lib/workflow/initial";
import type { InputSource, WorkflowAction, WorkflowState } from "@/lib/workflow/types";
import { canonicalJson } from "../canonical";
import { deriveRecordEvents, type DerivedEvent } from "../derive";

interface Sim {
  state: WorkflowState;
  events: DerivedEvent[];
  step(action: WorkflowAction): DerivedEvent[];
  say(
    text: string,
    ts: number,
    source?: InputSource,
    speaker?: "doctor" | "patient",
  ): DerivedEvent[];
}

function sim(): Sim {
  const s: Sim = {
    state: createInitialState(),
    events: [],
    step(action) {
      const prev = s.state;
      const next = workflowReducer(prev, action);
      s.state = next;
      const ev = deriveRecordEvents(action, prev, next);
      s.events.push(...ev);
      return ev;
    },
    say(text, ts, source = "mic", speaker = "doctor") {
      return s.step({
        type: "UTTERANCE",
        source,
        line: { id: `ln_${ts}`, speaker, text, lang: "en-IN", ts },
      });
    },
  };
  return s;
}

const types = (ev: DerivedEvent[]) => ev.map((e) => e.type);
const PCM = "Write parchi. Tab Paracetamol 2000 TDS for 3 days";

describe("deriveRecordEvents", () => {
  it("ignores actions outside a consult and housekeeping actions", () => {
    const s = sim();
    expect(s.step({ type: "TICK", now: 5 })).toEqual([]);
    expect(s.step({ type: "SET_ENGINE", engine: "gemini" })).toEqual([]);
    expect(s.step({ type: "INTERIM", text: "hello", now: 5 })).toEqual([]);
    expect(
      s.step({
        type: "FILTERED",
        line: {
          id: "f0",
          speaker: "doctor",
          text: "x",
          lang: "en-IN",
          ts: 5,
          filtered: "noise-gate",
        },
      }),
    ).toEqual([]);
  });

  it("START_CONSULT emits consult_started (tap)", () => {
    const s = sim();
    const ev = s.step({ type: "START_CONSULT", now: 1000 });
    expect(ev).toEqual([
      { type: "consult_started", source: "tap", at: 1000, data: { startedAt: 1000 } },
    ]);
  });

  it("utterance in IDLE starts the consult and logs the transcript line with its source", () => {
    const s = sim();
    const ev = s.say("Fever since two days", 2000, "mic", "patient");
    expect(types(ev)).toEqual(["consult_started", "transcript"]);
    expect(ev[1]).toMatchObject({
      type: "transcript",
      source: "voice",
      at: 2000,
      data: { lineId: "ln_2000", text: "Fever since two days", lang: "en-IN", source: "mic" },
    });
  });

  it("maps input sources", () => {
    const s = sim();
    s.step({ type: "START_CONSULT", now: 1 });
    const get = (src: InputSource, ts: number) => s.say("okay", ts, src)[0]!.source;
    expect(get("mic", 10)).toBe("voice");
    expect(get("hotkey", 11)).toBe("hotkey");
    expect(get("simulator", 12)).toBe("simulator");
    expect(get("text", 13)).toBe("text");
  });

  it("filtered lines are logged with the filtered reason", () => {
    const s = sim();
    s.step({ type: "START_CONSULT", now: 1 });
    const ev = s.step({
      type: "FILTERED",
      line: {
        id: "f1",
        speaker: "doctor",
        text: "background",
        lang: "en-IN",
        ts: 50,
        filtered: "tts-echo",
      },
    });
    expect(ev).toHaveLength(1);
    expect(ev[0]).toMatchObject({
      type: "transcript",
      data: { lineId: "f1", filtered: "tts-echo" },
    });
  });

  it("write parchi + a dose error: transcript, command, row_added, flag_shown", () => {
    const s = sim();
    s.step({ type: "START_CONSULT", now: 1 });
    const ev = s.say(PCM, 1000);
    expect(types(ev)).toEqual(["transcript", "command", "row_added", "flag_shown"]);
    const cmd = ev.find((e) => e.type === "command")!;
    expect(cmd.data).toMatchObject({ command: "write parchi", from: "LISTENING" });
    const flag = s.state.rows[0]!.flags[0]!;
    const shown = ev.find((e) => e.type === "flag_shown")!;
    expect(shown.source).toBe("system");
    expect(shown.data).toMatchObject({
      flagId: flag.id,
      kind: flag.kind,
      rowId: flag.rowId,
      message: flag.message,
    });
    expect(ev.find((e) => e.type === "row_added")!.data).toMatchObject({
      rowId: s.state.rows[0]!.id,
      frequency: s.state.rows[0]!.frequency,
      durationDays: 3,
    });
  });

  it("RESOLVE_FLAG by tap: flag_resolved with option label, source tap", () => {
    const s = sim();
    s.step({ type: "START_CONSULT", now: 1 });
    s.say(PCM, 1000);
    const flag = s.state.rows[0]!.flags[0]!;
    const keep = flag.options.findIndex((o) => o.action === "keep");
    const ev = s.step({ type: "RESOLVE_FLAG", flagId: flag.id, optionIndex: keep, now: 3000 });
    const resolved = ev.find((e) => e.type === "flag_resolved")!;
    expect(resolved).toMatchObject({
      source: "tap",
      at: 3000,
      data: {
        flagId: flag.id,
        optionIndex: keep,
        option: flag.options[keep]!.label,
        action: "keep",
      },
    });
    expect(ev.find((e) => e.type === "flag_shown")).toBeUndefined();
  });

  it("flag resolved by voice carries the utterance source and option", () => {
    const s = sim();
    s.step({ type: "START_CONSULT", now: 1 });
    s.say(PCM, 1000);
    const flag = s.state.rows[0]!.flags[0]!;
    const ev = s.say("keep as is", 2000, "mic");
    const keep = flag.options.findIndex((o) => o.action === "keep");
    const resolved = ev.find((e) => e.type === "flag_resolved");
    expect(resolved).toBeDefined();
    expect(resolved!.source).toBe("voice");
    expect(resolved!.data).toMatchObject({ flagId: flag.id, optionIndex: keep, action: "keep" });
  });

  it("an explicit source on the action overrides the tap default", () => {
    const s = sim();
    s.step({ type: "START_CONSULT", now: 1 });
    s.say(PCM, 1000);
    const flag = s.state.rows[0]!.flags[0]!;
    const keep = flag.options.findIndex((o) => o.action === "keep");
    const ev = s.step({
      type: "RESOLVE_FLAG",
      flagId: flag.id,
      optionIndex: keep,
      now: 3000,
      source: "mic",
    } as WorkflowAction);
    expect(ev.find((e) => e.type === "flag_resolved")!.source).toBe("voice");
  });

  it("DELETE_LINE emits row_deleted (and the flag goes with it)", () => {
    const s = sim();
    s.step({ type: "START_CONSULT", now: 1 });
    s.say(PCM, 1000);
    const row = s.state.rows[0]!;
    const ev = s.step({ type: "DELETE_LINE", line: 1, now: 2000 });
    expect(types(ev)).toEqual(["row_deleted"]);
    expect(ev[0]).toMatchObject({ source: "tap", data: { rowId: row.id, brand: row.brand } });
  });

  it("full flow: REVIEW via silence, committed via 'Done parchi', reopen re-enters dictation", () => {
    const s = sim();
    s.step({ type: "START_CONSULT", now: 1 });
    s.say("Write parchi. Tab Paracetamol 650 TDS for 3 days", 1000);
    expect(s.state.stage).toBe("COUNTDOWN");
    const review = s.step({ type: "TICK", now: s.state.countdownDeadline! + 1 });
    expect(review).toHaveLength(1);
    expect(review[0]).toMatchObject({
      type: "command",
      source: "system",
      data: { command: "silence", to: "REVIEW" },
    });

    const done = s.say("Done parchi", 20_000);
    expect(types(done)).toEqual(["transcript", "committed"]);
    expect(done[1]).toMatchObject({
      source: "voice",
      data: { rowCount: 1, rows: [{ brand: s.state.rows[0]!.brand, durationDays: 3 }] },
    });
    expect(s.state.stage).toBe("COMMITTED");

    const reopen = s.step({ type: "REOPEN", now: 30_000 });
    expect(reopen).toMatchObject([
      { type: "command", source: "tap", data: { command: "reopen", to: "DICTATING" } },
    ]);
  });

  it("CONFIRM by button commits with source tap", () => {
    const s = sim();
    s.step({ type: "START_CONSULT", now: 1 });
    s.say("Write parchi. Tab Paracetamol 650 TDS for 3 days", 1000);
    s.step({ type: "TICK", now: s.state.countdownDeadline! + 1 });
    const ev = s.step({ type: "CONFIRM", now: 15_000 });
    expect(types(ev)).toEqual(["committed"]);
    expect(ev[0]!.source).toBe("tap");
    expect(ev[0]!.at).toBe(15_000);
  });

  it("NEW_PATIENT mid-consult starts a new consult baseline", () => {
    const s = sim();
    s.step({ type: "START_CONSULT", now: 1 });
    s.say(PCM, 1000);
    const ev = s.step({ type: "NEW_PATIENT", now: 9000 });
    expect(types(ev)).toEqual(["consult_started"]);
    expect(ev[0]!.data.startedAt).toBe(9000);
    const ev2 = s.say(PCM, 9500);
    expect(types(ev2)).toContain("flag_shown");
    expect(types(ev2)).toContain("row_added");
  });

  it("finding_* events when state.findings is present (optional)", () => {
    const s = sim();
    s.step({ type: "START_CONSULT", now: 1 });
    const base = s.state;
    const finding = {
      id: "r1:consult",
      ruleId: "r1",
      severity: "warn",
      title: "NSAID in suspected dengue",
      reasoning: ["x"],
      citations: { transcriptLineIds: [], rowIds: [], ruleIds: ["r1"] },
      suggestion: "Use paracetamol",
      source: "NVBDCP",
      status: "open" as const,
    };
    const withOpen = { ...base, findings: [finding] } as unknown as WorkflowState;
    const a: WorkflowAction = { type: "TICK", now: 100 };
    const shown = deriveRecordEvents(a, base, withOpen);
    expect(shown.map((e) => e.type)).toEqual(["finding_shown"]);
    expect(shown[0]!.data).toMatchObject({ findingId: "r1:consult", ruleId: "r1" });

    const accepted = {
      ...base,
      findings: [{ ...finding, status: "accepted", resolvedAt: 500 }],
    } as unknown as WorkflowState;
    const acc = deriveRecordEvents(a, withOpen, accepted);
    expect(acc.map((e) => e.type)).toEqual(["finding_accepted"]);
    expect(acc[0]!.at).toBe(500);

    const over = {
      ...base,
      findings: [
        { ...finding, status: "overridden", overrideReason: "clinical judgement", resolvedAt: 600 },
      ],
    } as unknown as WorkflowState;
    const ov = deriveRecordEvents(a, withOpen, over);
    expect(ov.map((e) => e.type)).toEqual(["finding_overridden"]);
    expect(ov[0]!.data).toMatchObject({ reason: "clinical judgement" });
    expect(deriveRecordEvents(a, over, over)).toEqual([]);
  });

  it("every derived event is JSON-safe and canonicalisable across a whole scenario", () => {
    const s = sim();
    s.step({ type: "START_CONSULT", now: 1 });
    s.say("मुझे बुखार है", 100, "mic", "patient");
    s.say(PCM, 1000);
    const flag = s.state.rows[0]!.flags[0]!;
    s.step({ type: "RESOLVE_FLAG", flagId: flag.id, optionIndex: 0, now: 2000 });
    s.step({ type: "TICK", now: 999_999 });
    s.say("Done parchi", 1_000_000);
    expect(s.events.length).toBeGreaterThan(5);
    for (const e of s.events) {
      expect(() => canonicalJson(e.data)).not.toThrow();
      expect(JSON.parse(JSON.stringify(e.data))).toEqual(e.data);
      expect(Number.isFinite(e.at)).toBe(true);
    }
  });
});
