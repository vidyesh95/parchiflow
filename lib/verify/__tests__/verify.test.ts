import { describe, expect, it } from "vitest";
import { SCENARIOS } from "@/data/scenarios";
import { createChain, appendEvents } from "@/lib/record/chain";
import type { SecondOpinionFinding } from "@/lib/contracts";
import type { PrescriptionRow } from "@/lib/clinical/types";
import { createInitialState } from "@/lib/workflow/initial";
import { workflowReducer } from "@/lib/workflow/reducer";
import type { WorkflowState } from "@/lib/workflow/types";
import {
  fromState,
  runVerifiers,
  summarize,
  verifyCompleteness,
  verifyContraindication,
  verifyGrounding,
  verifyRecordCheck,
} from "../index";

function play(
  lines: { speaker: "doctor" | "patient"; text: string }[],
  patch: Parameters<typeof workflowReducer>[1] extends infer A
    ? A extends { type: "SET_PATIENT"; patch: infer P }
      ? P
      : never
    : never = {},
): WorkflowState {
  let state = workflowReducer(createInitialState(), { type: "SET_PATIENT", patch });
  let ts = 1_000_000;
  for (const [i, l] of lines.entries()) {
    ts += 2000;
    state = workflowReducer(state, {
      type: "UTTERANCE",
      line: { id: `t${i}`, speaker: l.speaker, text: l.text, lang: "en-IN", ts },
      source: "simulator",
    });
  }
  return state;
}

const failed = (r: { checks: { ok: boolean; id: string }[] }): string[] =>
  r.checks.filter((c) => !c.ok).map((c) => c.id);

describe("grounding", () => {
  const state = play([
    { speaker: "patient", text: "Doctor sahib, teen din se tez bukhar hai." },
    { speaker: "doctor", text: "Write parchi." },
    {
      speaker: "doctor",
      text: "Diagnosis viral fever. Tab Dolo 650 TDS for 5 days khane ke baad. Cap Pan-D 40 OD subah khali pet for 3 days. Advise CBC and Dengue NS1 test.",
    },
  ]);

  it("grounds every field of a genuine consult and cites the line", () => {
    const r = verifyGrounding(fromState(state));
    expect(failed(r)).toEqual([]);
    expect(r.total).toBeGreaterThanOrEqual(10);
    expect(r.checks.find((c) => c.id.endsWith(":drug"))?.transcriptLineIds).toEqual(["t2"]);
  });

  it("does not credit one row with another row's schedule", () => {
    const rows = state.rows.map((r, i) =>
      i === 1 ? { ...r, frequency: "TDS" as const, durationDays: 5 } : r,
    );
    const r = verifyGrounding({ ...fromState(state), rows });
    expect(failed(r)).toEqual([
      `grounding:${rows[1]!.id}:frequency`,
      `grounding:${rows[1]!.id}:duration`,
    ]);
    expect(r.checks.find((c) => !c.ok)?.detail).toMatch(/not heard in transcript/);
  });

  it("flags a fabricated drug and an invented diagnosis", () => {
    const fake: PrescriptionRow = {
      ...state.rows[0]!,
      id: "rowX",
      drugId: "azithral-500",
      brand: "Azithral 500",
      rawText: "Tab Azithral 500",
      strengthMg: 500,
      frequency: "OD",
      durationDays: 3,
    };
    const r = verifyGrounding({
      ...fromState(state),
      rows: [...state.rows, fake],
      diagnosis: "Typhoid",
    });
    expect(failed(r)).toEqual(
      expect.arrayContaining([
        "grounding:rowX:drug",
        "grounding:rowX:strength",
        "grounding:rowX:frequency",
        "grounding:rowX:duration",
        "grounding:diagnosis:diagnosis",
      ]),
    );
  });

  it("patient speech cannot ground a prescription", () => {
    const s = play([{ speaker: "patient", text: "Please give me Brufen 400 TDS for 5 days." }]);
    const row: PrescriptionRow = {
      ...state.rows[0]!,
      id: "rowP",
      drugId: "brufen-400",
      brand: "Brufen 400",
      rawText: "Tab Brufen 400",
      strengthMg: 400,
      frequency: "TDS",
      durationDays: 5,
    };
    expect(failed(verifyGrounding({ ...fromState(s), rows: [row] }))).toContain(
      "grounding:rowP:drug",
    );
  });

  it("grounds Devanagari frequency and duration words", () => {
    const s = play([
      { speaker: "doctor", text: "पर्ची लिखो." },
      { speaker: "doctor", text: "टैब डोलो 650 दिन में 3 बार 5 दिन खाने के बाद." },
    ]);
    expect(s.rows).toHaveLength(1);
    expect(failed(verifyGrounding(fromState(s)))).toEqual([]);
  });
});

describe("completeness", () => {
  const base = play(
    [
      { speaker: "doctor", text: "Write parchi." },
      { speaker: "doctor", text: "Tab Dolo 650 TDS." },
    ],
    { age: 30 },
  );

  it("flags missing duration and meal timing", () => {
    const r = verifyCompleteness(fromState(base));
    expect(failed(r)).toEqual([
      `completeness:${base.rows[0]!.id}:duration`,
      `completeness:${base.rows[0]!.id}:meal`,
    ]);
  });

  it("passes a fully specified row", () => {
    const s = play(
      [
        { speaker: "doctor", text: "Write parchi." },
        { speaker: "doctor", text: "Tab Dolo 650 TDS for 5 days khane ke baad." },
      ],
      { age: 30 },
    );
    expect(verifyCompleteness(fromState(s)).passed).toBe(verifyCompleteness(fromState(s)).total);
  });

  it("requires weight for a child and accepts it once recorded", () => {
    const s = play(
      [
        { speaker: "doctor", text: "Write parchi." },
        { speaker: "doctor", text: "Tab Dolo 650 BD for 3 days khane ke baad." },
      ],
      { age: 7 },
    );
    expect(failed(verifyCompleteness(fromState(s)))).toContain("completeness:patient:weight");
    const withWeight = { ...fromState(s), patient: { ...s.patient, weightKg: 22 } };
    expect(failed(verifyCompleteness(withWeight))).not.toContain("completeness:patient:weight");
  });

  it("exempts strength / meal for inhalers and STAT duration", () => {
    const row: PrescriptionRow = {
      ...base.rows[0]!,
      id: "rowI",
      drugId: "asthalin-inhaler",
      form: "Inhaler",
      strengthMg: null,
      frequency: "SOS",
      durationDays: null,
      meal: "any",
    };
    expect(verifyCompleteness({ ...fromState(base), rows: [row] }).checks.every((c) => c.ok)).toBe(
      true,
    );
  });
});

describe("contraindication", () => {
  const state = play(
    [
      { speaker: "patient", text: "Doctor sahib, teen din se tez bukhar hai aur badan dard hai." },
      { speaker: "doctor", text: "Write parchi." },
      { speaker: "doctor", text: "Diagnosis dengue. Tab Brufen 400 TDS for 5 days khane ke baad." },
    ],
    { age: 34 },
  );

  it("fails on an open critical finding", () => {
    const r = verifyContraindication(fromState(state));
    expect(r.checks.some((c) => !c.ok && c.id.includes("dengue-nsaid"))).toBe(true);
  });

  it("passes when accepted, or overridden with a reason; not when the reason is blank", () => {
    const open =
      state.findings.find((f) => f.ruleId === "dengue-nsaid") ??
      ({
        id: `dengue-nsaid:${state.rows[0]!.id}`,
        ruleId: "dengue-nsaid",
        severity: "critical",
        title: "x",
        reasoning: [],
        citations: { transcriptLineIds: [], rowIds: [], ruleIds: [] },
        suggestion: "",
        source: "",
        status: "open",
      } satisfies SecondOpinionFinding);
    const run = (patch: Partial<SecondOpinionFinding>) =>
      verifyContraindication({ ...fromState(state), findings: [{ ...open, ...patch }] });
    expect(run({ status: "accepted" }).checks.every((c) => c.ok)).toBe(true);
    expect(
      run({ status: "overridden", overrideReason: "Dengue ruled out by NS1" }).checks.every(
        (c) => c.ok,
      ),
    ).toBe(true);
    expect(run({ status: "overridden", overrideReason: "  " }).checks.some((c) => !c.ok)).toBe(
      true,
    );
  });

  it("is ok when nothing critical fires", () => {
    const s = play(
      [
        { speaker: "doctor", text: "Write parchi." },
        { speaker: "doctor", text: "Tab Dolo 650 TDS for 5 days khane ke baad." },
      ],
      { age: 30 },
    );
    expect(verifyContraindication(fromState(s))).toMatchObject({ passed: 1, total: 1 });
  });
});

describe("record", () => {
  it("passes an intact chain and fails a tampered one", async () => {
    const chain = createChain("c1", 1000);
    const rec = await appendEvents(chain, [
      { type: "consult_started", source: "system", data: {}, at: 1000 },
      { type: "row_added", source: "voice", data: { drug: "dolo-650" }, at: 2000 },
    ]);
    expect((await verifyRecordCheck(rec)).passed).toBe(1);
    const tampered = {
      ...rec,
      events: rec.events.map((e, i) => (i === 1 ? { ...e, data: { drug: "brufen-400" } } : e)),
    };
    const bad = await verifyRecordCheck(tampered);
    expect(bad.passed).toBe(0);
    expect(bad.checks[0]?.detail).toMatch(/event 1/);
  });
});

describe("runVerifiers", () => {
  const fever = SCENARIOS.find((s) => s.id === "fever-hinglish")!;
  let state = workflowReducer(createInitialState(), { type: "SET_PATIENT", patch: fever.patient });
  let ts = 1_000_000;
  for (const [i, l] of fever.lines.slice(0, -1).entries()) {
    ts += 2000;
    state = workflowReducer(state, {
      type: "UTTERANCE",
      line: { id: `f${i}`, speaker: l.speaker, text: l.text, lang: l.lang, ts },
      source: "simulator",
    });
  }

  it("passes the stock fever scenario end to end", () => {
    const results = runVerifiers(fromState(state));
    expect(results.map((r) => r.name)).toEqual(["grounding", "completeness", "contraindication"]);
    const { passed, total } = summarize(results);
    expect(total).toBeGreaterThan(8);
    expect(passed).toBe(total);
  });

  it("adds the record verifier when a record outcome is supplied", () => {
    const results = runVerifiers({
      ...fromState(state),
      record: { ok: true, badSeq: null, finalHash: "ab".repeat(32), events: 9 },
    });
    expect(results.at(-1)?.name).toBe("record");
  });

  it("is fast (< 5 ms median)", () => {
    const input = fromState(state);
    runVerifiers(input);
    const times: number[] = [];
    for (let i = 0; i < 30; i++) {
      const t0 = performance.now();
      runVerifiers(input);
      times.push(performance.now() - t0);
    }
    times.sort((a, b) => a - b);
    expect(times[15]!).toBeLessThan(5);
  });
});
