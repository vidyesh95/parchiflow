import { describe, expect, it } from "vitest";
import { resolveFindingByVoice } from "@/lib/clinical";
import { createInitialState } from "../initial";
import { workflowReducer } from "../reducer";
import type { WorkflowAction, WorkflowState } from "../types";

let t = 1_000_000;
let n = 0;

function say(
  state: WorkflowState,
  text: string,
  speaker: "doctor" | "patient" = "doctor",
): WorkflowState {
  t += 1000;
  const line = { id: `so${n++}`, speaker, text, lang: "en-IN" as const, ts: t };
  return workflowReducer(state, { type: "UTTERANCE", line, source: "simulator" });
}

function act(state: WorkflowState, action: WorkflowAction): WorkflowState {
  return workflowReducer(state, action);
}

function denguePatient(): WorkflowState {
  let s = workflowReducer(createInitialState(), { type: "START_CONSULT", now: t });
  s = act(s, { type: "SET_PATIENT", patch: { age: 34 } });
  s = say(s, "I have high fever and body pain since 2 days", "patient");
  return s;
}

const isQuestion = (x: string): boolean => x.startsWith("Doctor, ") && x.endsWith("?");
const spoken = (s: WorkflowState): string[] =>
  s.effects.flatMap((e) => (e.type === "speak" ? [e.text] : []));

function withIbuprofen(): WorkflowState {
  let s = denguePatient();
  s = say(s, "Write parchi");
  return say(s, "Tab Ibuprofen 400 TDS for 3 days");
}

describe("Second Opinion in the workflow", () => {
  it("setup: dengue differential from the conversation", () => {
    expect(denguePatient().differentials.map((d) => d.id)).toContain("dengue");
  });

  it("critical finding holds the parchi and is spoken once", () => {
    let s = withIbuprofen();
    expect(s.stage).toBe("SAFETY_HOLD");
    const crit = s.findings.filter((f) => f.severity === "critical" && f.status === "open");
    expect(crit.map((f) => f.ruleId)).toEqual(["dengue-nsaid"]);
    const prompts = spoken(s).filter(isQuestion);
    expect(prompts).toEqual([
      "Doctor, Ibuprofen may worsen bleeding in suspected dengue. Shall I replace it with Paracetamol 650?",
    ]);
    // unrelated chatter re-settles but never repeats the prompt
    s = act(s, { type: "ACK_EFFECTS", ids: s.effects.map((e) => e.id) });
    s = say(s, "hmm let me think");
    expect(spoken(s).filter(isQuestion)).toEqual([]);
    expect(s.announcedFindingIds).toHaveLength(1);
  });

  it("confirm is blocked while a critical is open (voice and button)", () => {
    const s = withIbuprofen();
    expect(say(s, "confirm").stage).toBe("SAFETY_HOLD");
    expect(act(s, { type: "CONFIRM", now: t }).stage).toBe("SAFETY_HOLD");
    expect(say(s, "Done parchi").stage).toBe("SAFETY_HOLD");
  });

  it("'accept' swaps the offending row for the safer drug and leaves SAFETY_HOLD", () => {
    const s = say(withIbuprofen(), "accept");
    expect(s.rows.map((r) => r.brand)).toEqual(["Dolo 650"]);
    expect(s.findings.find((f) => f.ruleId === "dengue-nsaid")).toMatchObject({
      status: "accepted",
      resolvedAt: expect.any(Number),
    });
    expect(s.stage).not.toBe("SAFETY_HOLD");
  });

  it("'override because ...' stores the reason, keeps the row and unblocks", () => {
    let s = say(withIbuprofen(), "override because platelets normal yesterday");
    expect(s.rows).toHaveLength(1);
    expect(s.findings.find((f) => f.ruleId === "dengue-nsaid")).toMatchObject({
      status: "overridden",
      overrideReason: "platelets normal yesterday",
    });
    expect(s.stage).toBe("COUNTDOWN");
    // the overridden finding is not re-opened by later recomputes
    s = say(s, "Tab Dolo 650 TDS for 3 days");
    expect(s.findings.find((f) => f.ruleId === "dengue-nsaid")?.status).toBe("overridden");
    expect(say(s, "confirm").stage).toBe("COMMITTED");
  });

  it("tap equivalent: RESOLVE_FINDING accept / override with empty reason", () => {
    const base = withIbuprofen();
    const id = base.findings[0]!.id;
    expect(
      act(base, { type: "RESOLVE_FINDING", findingId: id, decision: "accept", now: t }).rows.map(
        (r) => r.brand,
      ),
    ).toEqual(["Dolo 650"]);
    const o = act(base, { type: "RESOLVE_FINDING", findingId: id, decision: "override", now: t });
    expect(o.findings[0]).toMatchObject({ status: "overridden", overrideReason: "" });
  });

  it("missing_test appears only at REVIEW; accept adds CBC and NS1", () => {
    let s = workflowReducer(createInitialState(), { type: "START_CONSULT", now: t });
    s = say(s, "fever since 5 days", "patient");
    s = say(s, "Write parchi");
    s = say(s, "Tab Dolo 650 TDS for 3 days");
    expect(s.stage).toBe("COUNTDOWN");
    expect(s.findings.filter((f) => f.ruleId === "fever-no-workup")).toHaveLength(0);
    s = act(s, { type: "TICK", now: t + 10_001 });
    expect(s.stage).toBe("REVIEW");
    const f = s.findings.find((x) => x.ruleId === "fever-no-workup");
    expect(f?.status).toBe("open");
    // major never blocks, so confirm would commit; accept instead:
    s = say(s, "accept");
    expect(s.stage).toBe("REVIEW");
    expect(s.labs.map((l) => l.name)).toEqual(
      expect.arrayContaining(["CBC", "Dengue NS1 Antigen"]),
    );
    expect(s.findings.find((x) => x.ruleId === "fever-no-workup")?.status).toBe("accepted");
  });

  it("a major finding does not block confirm", () => {
    let s = workflowReducer(createInitialState(), { type: "START_CONSULT", now: t });
    s = say(s, "fever since 5 days", "patient");
    s = say(s, "Write parchi");
    s = say(s, "Tab Dolo 650 TDS for 3 days");
    s = act(s, { type: "TICK", now: t + 10_001 });
    expect(s.findings.some((f) => f.severity === "major" && f.status === "open")).toBe(true);
    expect(say(s, "confirm").stage).toBe("COMMITTED");
  });

  it("missing ORS: accept adds an ORS row", () => {
    let s = workflowReducer(createInitialState(), { type: "START_CONSULT", now: t });
    s = say(s, "loose motion since 1 day", "patient");
    s = say(s, "Write parchi");
    s = say(s, "Tab Sporlac OD for 3 days");
    s = act(s, { type: "TICK", now: t + 10_001 });
    expect(s.findings.find((f) => f.ruleId === "gastroenteritis-no-ors")?.status).toBe("open");
    s = say(s, "accept");
    expect(s.rows.some((r) => r.drugId === "ors-electral" && r.durationDays === 3)).toBe(true);
    expect(s.stage).toBe("REVIEW");
  });

  it("ordinary dictation containing 'except' / 'acceptable' never resolves", () => {
    let s = withIbuprofen();
    s = say(s, "Tab Pan 40 OD except on sundays");
    s = say(s, "Tab Dolo 650 TDS acceptable");
    expect(s.findings.find((f) => f.ruleId === "dengue-nsaid")?.status).toBe("open");
    expect(s.stage).toBe("SAFETY_HOLD");
  });

  it("accept does nothing when no finding is open", () => {
    let s = denguePatient();
    s = say(s, "Write parchi");
    s = say(s, "Tab Dolo 650 TDS for 3 days");
    expect(say(s, "accept").rows).toHaveLength(1);
  });
});

describe("resolveFindingByVoice", () => {
  it.each([
    ["accept", "accept", ""],
    ["Accept karo", "accept", ""],
    ["theek hai accept", "accept", ""],
    ["एक्सेप्ट", "accept", ""],
    ["स्वीकार", "accept", ""],
    ["override", "override", ""],
    ["over ride", "override", ""],
    ["overwrite", "override", ""],
    ["ओवरराइड", "override", ""],
    ["Override because platelets are normal", "override", "platelets are normal"],
    ["override kyunki platelet theek hai", "override", "platelet theek hai"],
    ["override since patient is stable", "override", "patient is stable"],
    ["override as per consultant", "override", "per consultant"],
  ])("%s", (text, decision, reason) => {
    expect(resolveFindingByVoice(text)).toEqual({ decision, reason });
  });

  it.each([
    "except for sundays",
    "acceptable range",
    "tab dolo 650 accept",
    "the override is not needed here at all because of many other reasons that go on and on and on and on and on",
    "tab ibuprofen 400 tds",
    "",
  ])("ignores: %s", (text) => {
    expect(resolveFindingByVoice(text)).toBeNull();
  });
});
