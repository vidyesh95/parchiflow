import { describe, expect, it } from "vitest";
import {
  createIdGenerator,
  findingPrompt,
  parseDictation,
  resolveByVoice,
  validateRows,
} from "@/lib/clinical";
import type { PrescriptionRow } from "@/lib/clinical";
import { misheardPrompt } from "@/lib/clinical/safety";
import { fromState, verifyGrounding } from "@/lib/verify";
import { createInitialState } from "../initial";
import { REMINDER_AFTER_MS, workflowReducer } from "../reducer";
import type { WorkflowAction, WorkflowState } from "../types";

let t = 5_000_000;
let n = 0;
const act = (s: WorkflowState, a: WorkflowAction): WorkflowState => workflowReducer(s, a);
function say(
  state: WorkflowState,
  text: string,
  speaker: "doctor" | "patient" = "doctor",
): WorkflowState {
  t += 1000;
  return act(state, {
    type: "UTTERANCE",
    line: { id: `ts${n++}`, speaker, text, lang: "en-IN", ts: t },
    source: "simulator",
  });
}
const spoken = (s: WorkflowState): string[] =>
  s.effects.flatMap((e) => (e.type === "speak" ? [e.text] : []));
const questions = (s: WorkflowState): string[] =>
  spoken(s).filter((x) => x.startsWith("Doctor, ") && x.endsWith("?"));
const clear = (s: WorkflowState): WorkflowState =>
  act(s, { type: "ACK_EFFECTS", ids: s.effects.map((e) => e.id) });
const openWindow = (s: WorkflowState): WorkflowState =>
  s.askedEffectId ? act(s, { type: "ANSWER_WINDOW_OPEN", effectId: s.askedEffectId, now: t }) : s;
const dengue = (s: WorkflowState) => s.findings.find((f) => f.ruleId === "dengue-nsaid");

function patient(age: number): WorkflowState {
  let s = act(createInitialState(), { type: "START_CONSULT", now: t });
  s = act(s, { type: "SET_PATIENT", patch: { age } });
  return say(s, "I have high fever and body pain since 2 days", "patient");
}
const dictate = (s: WorkflowState, text: string) => say(say(s, "Write parchi"), text);

const MISHEARD = "Doctor, I may have misheard line 2. Did you mean Dolo 650?";
const DROP_COVERED =
  "Doctor, Ibuprofen may worsen bleeding in suspected dengue. Paracetamol already covers the fever. Shall I drop Ibuprofen?";

describe("two-stage hold: misheard medicine first, finding second", () => {
  const held = () =>
    dictate(patient(34), "Tab Ibuprofen 400 BD for 3 days. Tab Dola 650 TDS for 5 days.");

  it("one utterance with a misheard drug and a dengue NSAID asks only the misheard question", () => {
    const s = held();
    expect(s.stage).toBe("SAFETY_HOLD");
    expect(questions(s)).toEqual([MISHEARD]);
    expect(dengue(s)?.status).toBe("open");
    expect(s.askedFindingId).toBeNull();
    expect(s.askedAt).toBeNull();
    expect(s.askedEffectId).toBeNull();
    expect(s.answerFallbackAt).toBeNull();
    expect(s.announcedFindingIds).toEqual([]);
  });

  it("neither the 15 s reminder nor the answer window fires for the finding that was not asked", () => {
    const s = held();
    const later = act(s, { type: "TICK", now: t + 120_000 });
    expect(later.answerOpenAt).toBeNull();
    expect(spoken(later)).toEqual(spoken(s));
    expect(act(s, { type: "ANSWER_WINDOW_OPEN", now: t + 5 }).answerOpenAt).toBeNull();
  });

  it("a yes-to-the-finding ('Haan, hata do.') while the misheard question is open accepts nothing", () => {
    const s = say(held(), "Haan, hata do.");
    expect(dengue(s)?.status).toBe("open");
    expect(s.rows).toHaveLength(2);
    expect(s.stage).toBe("SAFETY_HOLD");
  });

  it("'Haan, Dolo 650.' confirms line 2, leaves the finding open, then asks the dengue question", () => {
    const s = say(clear(held()), "Haan, Dolo 650.");
    expect(s.rows[1]).toMatchObject({ line: 2, brand: "Dolo 650", confidence: 1, flags: [] });
    expect(dengue(s)?.status).toBe("open");
    expect(s.rows.some((r) => /ibuprofen|brufen/i.test(r.brand))).toBe(true);
    expect(spoken(s)).toEqual([DROP_COVERED]);
    expect(s.askedFindingId).toBe(dengue(s)?.id);
    expect(s.askedEffectId).not.toBeNull();
    expect(s.stage).toBe("SAFETY_HOLD");
  });

  it("then 'Haan, hata do.' accepts the finding", () => {
    let s = say(clear(held()), "Haan, Dolo 650.");
    s = clear(openWindow(s));
    s = say(s, "Haan, hata do.");
    expect(dengue(s)?.status).toBe("accepted");
    expect(s.rows.map((r) => r.brand)).toEqual(["Dolo 650"]);
    expect(spoken(s)).toEqual(["Dropped. Paracetamol stays for fever."]);
    expect(s.stage).not.toBe("SAFETY_HOLD");
  });

  it("a bare 'haan' answers a one-candidate misheard question (and never a finding)", () => {
    const s = say(clear(held()), "haan");
    expect(s.rows[1]).toMatchObject({ brand: "Dolo 650", flags: [] });
    expect(dengue(s)?.status).toBe("open");
    expect(questions(s)).toEqual([DROP_COVERED]);
  });

  it("a question already asked is withdrawn when a misheard drug appears, then asked again", () => {
    let s = dictate(patient(34), "Tab Ibuprofen 400 BD for 3 days");
    expect(s.askedFindingId).not.toBeNull();
    s = say(clear(s), "Tab Dola 650 TDS for 5 days");
    expect(s.askedFindingId).toBeNull();
    expect(questions(s)).toEqual([MISHEARD]);
    s = say(clear(s), "Haan, Dolo 650.");
    expect(questions(s)).toEqual([DROP_COVERED]);
  });

  it("a LASA row gets its LASA question only, no extra low_confidence flag", () => {
    const s = dictate(patient(40), "Tab Azithro 500 OD for 3 days");
    expect(s.rows[0]!.flags.map((f) => f.kind)).toEqual(["lasa"]);
    for (const conf of [0.5, 0.7]) {
      const row = { ...s.rows[0]!, confidence: conf, flags: [], confirmed: false };
      expect(validateRows([row], { age: 40 })[0]!.flags.map((f) => f.kind)).toEqual(["lasa"]);
    }
  });
});

describe("misheard prompts", () => {
  const nextId = createIdGenerator();
  const rowOf = (text: string, patch: Partial<PrescriptionRow> = {}): PrescriptionRow => {
    const r = parseDictation(text, "en-IN").rows[0]!;
    return { ...r, id: nextId("row"), line: 3, flags: [], confirmed: false, ...patch };
  };
  const flagOf = (row: PrescriptionRow) =>
    validateRows([row], { age: 40 })[0]!.flags.find((f) => f.kind === "low_confidence");

  it("formats the three shapes", () => {
    expect(misheardPrompt(2, ["Dolo 650"])).toBe(
      "Doctor, I may have misheard line 2. Did you mean Dolo 650?",
    );
    expect(misheardPrompt(2, ["Dolo 650", "Calpol 500"])).toBe(
      "Doctor, I may have misheard line 2. Did you mean Dolo 650 or Calpol 500?",
    );
    expect(misheardPrompt(4, ["A", "B", "C"])).toBe(
      "Doctor, I may have misheard line 4. Did you mean A, B or C?",
    );
    expect(misheardPrompt(5, [])).toBe(
      "Doctor, I didn't catch the medicine on line 5. Please say it again.",
    );
  });

  it("one candidate: a fuzzy-only match is confirmed, brand / generic / alias matches are not", () => {
    expect(flagOf(rowOf("Tab Dola 650 TDS for 5 days"))?.prompt).toBe(
      "Doctor, I may have misheard line 3. Did you mean Dolo 650?",
    );
    for (const ok of ["Tab Dolo 650 TDS", "Tab Paracetamol 650 TDS", "Tab Ibuprofen 400 BD"]) {
      expect(flagOf(rowOf(ok))).toBeUndefined();
    }
    expect(flagOf(rowOf("Tab Dolo 650 TDS", { confidence: 0.85 }))).toBeUndefined();
    expect(flagOf(rowOf("Tab Dolo 650 TDS", { confidence: 0.8 }))).toBeDefined();
  });

  it("several candidates are listed (max 3); none means ask to repeat", () => {
    const multi = flagOf(rowOf("Tab Calpol 250 TDS", { confidence: 0.7 }));
    expect(multi?.prompt).toMatch(/^Doctor, I may have misheard line 3\. Did you mean .+ or .+\?$/);
    expect(multi!.options.filter((o) => o.action === "replace").length).toBeGreaterThanOrEqual(2);
    const none = flagOf(rowOf("Tab Dolo 650 TDS", { rawText: "Tab Zzyzxq", confidence: 0.4 }));
    expect(none?.prompt).toBe(
      "Doctor, I didn't catch the medicine on line 3. Please say it again.",
    );
  });

  it("resolveByVoice strips yes-words; a bare yes only picks a single low_confidence candidate", () => {
    const flag = flagOf(rowOf("Tab Dola 650 TDS for 5 days"))!;
    const dolo = flag.options.findIndex((o) => o.action === "replace");
    expect(resolveByVoice("Haan, Dolo 650.", [flag])).toEqual({
      flagId: flag.id,
      optionIndex: dolo,
    });
    expect(resolveByVoice("haan", [flag])).toEqual({ flagId: flag.id, optionIndex: dolo });
    expect(resolveByVoice("Yes.", [flag])).toEqual({ flagId: flag.id, optionIndex: dolo });
    const multi = flagOf(rowOf("Tab Calpol 250 TDS", { confidence: 0.7 }))!;
    expect(resolveByVoice("haan", [multi])).toBeNull();
    const lasa = validateRows([rowOf("Tab Azithro 500 OD")], { age: 40 })[0]!.flags[0]!;
    expect(lasa.kind).toBe("lasa");
    expect(resolveByVoice("haan", [lasa])).toBeNull();
    expect(resolveByVoice("Haan, Azithromycin 500", [lasa])).not.toBeNull();
  });
});

describe("spoken alternative: swap when the safer drug is missing", () => {
  const swapState = () => dictate(patient(34), "Tab Ibuprofen 400 TDS for 3 days");

  it("asks to swap, accept replaces the row with the rule's drug, and says so", () => {
    let s = swapState();
    expect(questions(s)).toEqual([
      "Doctor, Ibuprofen may worsen bleeding in suspected dengue. Shall I replace it with Paracetamol 650?",
    ]);
    s = clear(openWindow(s));
    s = say(s, "haan");
    expect(s.rows).toHaveLength(1);
    expect(s.rows[0]).toMatchObject({
      line: 1,
      brand: "Dolo 650",
      frequency: "TDS",
      meal: "after_food",
      durationDays: 3,
      source: "rule",
      ruleId: "dengue-nsaid",
      flags: [],
    });
    expect(spoken(s)).toEqual(["Swapped. Paracetamol 650, three times a day."]);
    expect(s.removedMolecules).toContain("ibuprofen");
    expect(s.removedMolecules).not.toContain("paracetamol");
  });

  it("the swapped row is grounded by the accepted finding; a rule row without one is not", () => {
    let s = swapState();
    s = clear(openWindow(s));
    s = say(s, "haan");
    const g = verifyGrounding(fromState(s));
    expect(g.passed).toBe(g.total);
    const row = s.rows[0]!;
    expect(g.checks.some((c) => c.rowId === row.id && c.ok)).toBe(true);
    const unaccepted = verifyGrounding({ ...fromState(s), findings: [] });
    expect(unaccepted.checks.filter((c) => c.rowId === row.id).some((c) => !c.ok)).toBe(true);
  });

  it("a late Gemini analysis does not re-add the dropped Ibuprofen", () => {
    let s = swapState();
    s = clear(openWindow(s));
    s = say(s, "haan");
    const late = act(s, {
      type: "APPLY_LLM",
      mode: "dictation",
      now: t + 10,
      analysis: {
        speaker: "doctor",
        gloss: null,
        symptoms: [],
        askedKeys: [],
        diagnosis: null,
        rxRows: [
          {
            rawText: "Tab Ibuprofen 400 TDS for 3 days",
            drugName: "Ibuprofen 400",
            strengthMg: 400,
            frequency: "TDS",
            durationDays: 3,
            meal: "any",
          },
        ],
        labs: [],
      },
    });
    expect(late.rows.map((r) => r.brand)).toEqual(["Dolo 650"]);
  });

  it("a child under 12 gets no swap offer: plain drop wording and the plain ack", () => {
    let s = dictate(patient(8), "Tab Ibuprofen 400 TDS for 3 days");
    expect(questions(s)).toEqual([
      "Doctor, Ibuprofen may worsen bleeding in suspected dengue. Shall I drop it from the prescription?",
    ]);
    expect(
      findingPrompt({ ruleId: "dengue-nsaid", title: "" }, "Ibuprofen", {
        age: 8,
        rxMolecules: ["paracetamol"],
      }),
    ).toBe(
      "Doctor, Ibuprofen may worsen bleeding in suspected dengue. Shall I drop it from the prescription?",
    );
    s = clear(openWindow(s));
    s = say(s, "haan, hata do");
    expect(s.rows.some((r) => r.source === "rule")).toBe(false);
    expect(spoken(s)).toEqual(["Dropped."]);
  });

  it("unknown age counts as 'applies'", () => {
    expect(
      findingPrompt({ ruleId: "dengue-nsaid", title: "" }, "Ibuprofen", { age: null }),
    ).toMatch(/replace it with Paracetamol 650/);
  });

  it("drop without alternative but with an ack hint (fq-child): 'Dropped.' + hint", () => {
    let s = dictate(patient(8), "Tab Ciprofloxacin 500 BD for 5 days");
    s = clear(openWindow(s));
    s = say(s, "haan, hata do");
    expect(spoken(s)).toEqual(["Dropped. If an antibiotic is needed, choose a non-quinolone."]);
  });

  it("fq-child without diarrhoea / gastroenteritis (e.g. a UTI) keeps the drop prompt and the hint", () => {
    let s = act(createInitialState(), { type: "START_CONSULT", now: t });
    s = act(s, { type: "SET_PATIENT", patch: { age: 6 } });
    s = say(s, "burning urine since 2 days", "patient");
    s = dictate(s, "Tab Ciplox 500 BD for 5 days");
    expect(s.symptoms.some((x) => x.key === "diarrhoea")).toBe(false);
    expect(questions(s)).toEqual([
      "Doctor, Ciprofloxacin is not recommended for a 6-year-old. Shall I drop it from the prescription?",
    ]);
    s = clear(openWindow(s));
    s = say(s, "haan, badal do");
    expect(s.rows).toHaveLength(0);
    expect(spoken(s)).toEqual(["Dropped. If an antibiotic is needed, choose a non-quinolone."]);
  });

  it("fq-child offers zinc only while diarrhoea / gastroenteritis is active", () => {
    const scope = (key: string) => ({
      symptoms: [{ key, negated: false }],
      differentials: [],
      diagnosis: null,
    });
    const base = { age: 6, rxMolecules: ["paracetamol"] };
    const rule = { ruleId: "fq-child", title: "" };
    expect(findingPrompt(rule, "Ciprofloxacin", { ...base, scope: scope("diarrhoea") })).toMatch(
      /Shall I replace it with Zinc 20 mg for 14 days\?$/,
    );
    expect(findingPrompt(rule, "Ciprofloxacin", { ...base, scope: scope("cough") })).toMatch(
      /Shall I drop it from the prescription\?$/,
    );
    expect(findingPrompt(rule, "Ciprofloxacin", base)).toMatch(
      /Shall I drop it from the prescription\?$/,
    );
    const negated = {
      symptoms: [{ key: "diarrhoea", negated: true }],
      differentials: [],
      diagnosis: null,
    };
    expect(findingPrompt(rule, "Ciprofloxacin", { ...base, scope: negated })).toMatch(/drop it/);
    expect(
      findingPrompt(rule, "Ciprofloxacin", {
        ...base,
        scope: { symptoms: [], differentials: [], diagnosis: "acute gastroenteritis" },
      }),
    ).toMatch(/replace it with Zinc/);
  });

  it("REMINDER_AFTER_MS reminder still fires for an asked finding", () => {
    let s = openWindow(swapState());
    s = act(s, { type: "TICK", now: s.answerOpenAt! + REMINDER_AFTER_MS });
    expect(spoken(s)).toContain("Doctor, Ibuprofen is still on hold.");
  });
});
