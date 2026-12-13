import { describe, expect, it } from "vitest";
import { resolveFindingAnswer } from "@/lib/clinical";
import { createInitialState } from "../initial";
import { REMINDER_AFTER_MS, reminderPrompt, workflowReducer } from "../reducer";
import type { WorkflowAction, WorkflowState } from "../types";

let t = 2_000_000;
let n = 0;

function act(state: WorkflowState, action: WorkflowAction): WorkflowState {
  return workflowReducer(state, action);
}

function say(
  state: WorkflowState,
  text: string,
  speaker: "doctor" | "patient" = "doctor",
): WorkflowState {
  t += 1000;
  const line = { id: `qa${n++}`, speaker, text, lang: "en-IN" as const, ts: t };
  return act(state, { type: "UTTERANCE", line, source: "simulator" });
}

function start(age: number): WorkflowState {
  const s = act(createInitialState(), { type: "START_CONSULT", now: t });
  return act(s, { type: "SET_PATIENT", patch: { age } });
}

function denguePatient(): WorkflowState {
  return say(start(34), "I have high fever and body pain since 2 days", "patient");
}

/** Ibuprofen in suspected dengue; Dolo 650 optionally alongside. */
function asking(withDolo = true): WorkflowState {
  const s = say(denguePatient(), "Write parchi");
  return say(
    s,
    withDolo
      ? "Diagnosis viral fever. Tab Ibuprofen 400 BD for 3 days. Tab Dolo 650 TDS for 5 days."
      : "Tab Ibuprofen 400 TDS for 3 days",
  );
}

const spokenTexts = (s: WorkflowState): string[] =>
  s.effects.flatMap((e) => (e.type === "speak" ? [e.text] : []));
const questions = (s: WorkflowState): string[] =>
  spokenTexts(s).filter((x) => x.startsWith("Doctor, ") && x.endsWith("?"));
const hasIbuprofen = (s: WorkflowState): boolean =>
  s.rows.some((r) => /ibuprofen|brufen/i.test(r.brand));
const dengue = (s: WorkflowState) => s.findings.find((f) => f.ruleId === "dengue-nsaid");
const clearEffects = (s: WorkflowState): WorkflowState =>
  act(s, { type: "ACK_EFFECTS", ids: s.effects.map((e) => e.id) });

const QUESTION =
  "Doctor, Ibuprofen may worsen bleeding in suspected dengue. Paracetamol already covers the fever. Shall I drop Ibuprofen?";
const SWAP_QUESTION =
  "Doctor, Ibuprofen may worsen bleeding in suspected dengue. Shall I replace it with Paracetamol 650?";

describe("assistant asks, the doctor answers by voice", () => {
  it("asks one question when Ibuprofen meets suspected dengue and remembers it", () => {
    const s = asking();
    expect(s.stage).toBe("SAFETY_HOLD");
    expect(questions(s)).toEqual([QUESTION]);
    expect(s.askedFindingId).toBe(dengue(s)?.id);
    expect(s.askedAt).not.toBeNull();
    expect(s.answerOpenAt).toBeNull();
    const speak = s.effects.find((e) => e.type === "speak" && e.text === QUESTION);
    expect(s.askedEffectId).toBe(speak?.id);
  });

  it("a yes before the assistant finished speaking is ignored", () => {
    const s = say(asking(), "haan, hata do");
    expect(hasIbuprofen(s)).toBe(true);
    expect(dengue(s)?.status).toBe("open");
    expect(s.stage).toBe("SAFETY_HOLD");
    expect(s.askedFindingId).not.toBeNull();
    // a bare yes / ok never resolves anything else either
    for (const word of ["haan", "ok", "yes"]) {
      const r = say(asking(), word);
      expect(r.rows.length).toBe(asking().rows.length);
      expect(r.stage).toBe("SAFETY_HOLD");
    }
  });

  it("ANSWER_WINDOW_OPEN with a stale effect id is ignored; the right one opens the window", () => {
    const s = asking();
    const stale = act(s, { type: "ANSWER_WINDOW_OPEN", effectId: "fx_stale", now: t + 5 });
    expect(stale.answerOpenAt).toBeNull();
    const open = act(s, { type: "ANSWER_WINDOW_OPEN", effectId: s.askedEffectId!, now: t + 5 });
    expect(open.answerOpenAt).toBe(t + 5);
    // no id given: always matches
    expect(act(s, { type: "ANSWER_WINDOW_OPEN", now: t + 7 }).answerOpenAt).toBe(t + 7);
  });

  it("'haan, hata do' after the window drops the row and acknowledges", () => {
    let s = asking();
    s = act(s, { type: "ANSWER_WINDOW_OPEN", effectId: s.askedEffectId!, now: t });
    s = clearEffects(s);
    s = say(s, "haan, hata do");
    expect(hasIbuprofen(s)).toBe(false);
    expect(s.rows.some((r) => /dolo/i.test(r.brand))).toBe(true);
    expect(dengue(s)?.status).toBe("accepted");
    expect(s.stage).not.toBe("SAFETY_HOLD");
    expect(s.askedFindingId).toBeNull();
    expect(spokenTexts(s)).toEqual(["Dropped. Paracetamol stays for fever."]);
  });

  it("offers a swap and acknowledges it when no paracetamol is on the prescription", () => {
    let s = asking(false);
    expect(questions(s)).toEqual([SWAP_QUESTION]);
    s = act(s, { type: "ANSWER_WINDOW_OPEN", now: t });
    s = clearEffects(s);
    s = say(s, "yes");
    expect(s.rows).toHaveLength(1);
    expect(s.rows[0]).toMatchObject({
      brand: "Dolo 650",
      frequency: "TDS",
      meal: "after_food",
      durationDays: 3,
      source: "rule",
      ruleId: "dengue-nsaid",
    });
    expect(spokenTexts(s)).toEqual(["Swapped. Paracetamol 650, three times a day."]);
  });

  it("'no, platelets were normal yesterday' overrides with that reason", () => {
    let s = asking();
    s = act(s, { type: "ANSWER_WINDOW_OPEN", now: t });
    s = clearEffects(s);
    s = say(s, "no, platelets were normal yesterday");
    expect(hasIbuprofen(s)).toBe(true);
    expect(dengue(s)).toMatchObject({
      status: "overridden",
      overrideReason: "platelets were normal yesterday",
    });
    expect(s.askedFindingId).toBeNull();
    expect(spokenTexts(s)).toEqual(["Understood. Ibuprofen stays; your reason is logged."]);
    // "because" is stripped from the reason
    let b = asking();
    b = act(b, { type: "ANSWER_WINDOW_OPEN", now: t });
    b = say(b, "nahi, because platelets normal hain");
    expect(dengue(b)?.overrideReason).toBe("platelets normal hain");
  });

  it("a bare 'no' overrides without a reason and the ack omits it", () => {
    let s = asking();
    s = act(s, { type: "ANSWER_WINDOW_OPEN", now: t });
    s = clearEffects(s);
    s = say(s, "no");
    expect(dengue(s)?.status).toBe("overridden");
    expect(spokenTexts(s)).toEqual(["Understood. Ibuprofen stays."]);
  });

  it("the old accept / override words keep working regardless of the window", () => {
    expect(hasIbuprofen(say(asking(), "accept"))).toBe(false);
    expect(dengue(say(asking(), "override because platelets are fine"))?.status).toBe("overridden");
  });

  it("a tap on RESOLVE_FINDING also acknowledges and clears the question", () => {
    let s = asking();
    s = clearEffects(s);
    s = act(s, { type: "RESOLVE_FINDING", findingId: dengue(s)!.id, decision: "accept", now: t });
    expect(hasIbuprofen(s)).toBe(false);
    expect(s.askedFindingId).toBeNull();
    expect(spokenTexts(s)).toEqual(["Dropped. Paracetamol stays for fever."]);
  });

  it("a LASA answer still resolves through resolveByVoice, and a yes does not", () => {
    let s = say(start(40), "Write parchi");
    s = say(s, "Tab Azithro 500 OD for 3 days");
    expect(s.stage).toBe("SAFETY_HOLD");
    expect(s.askedFindingId).toBeNull();
    expect(spokenTexts(s)).toContain("Doctor, did you mean Azithromycin 500mg or Erythromycin?");
    expect(say(s, "haan").stage).toBe("SAFETY_HOLD");
    const fixed = say(s, "Azithromycin 500");
    expect(fixed.rows[0]?.flags).toHaveLength(0);
    expect(fixed.stage).not.toBe("SAFETY_HOLD");
  });

  it("Azithromycin-style LASA answer is not swallowed while a finding question is open", () => {
    let s = say(start(40), "I have high fever and body pain since 2 days", "patient");
    s = say(s, "Write parchi");
    s = say(s, "Tab Azithro 500 OD for 3 days. Tab Ibuprofen 400 BD for 3 days.");
    s = act(s, { type: "ANSWER_WINDOW_OPEN", now: t });
    s = say(s, "Azithromycin 500");
    expect(dengue(s)?.status).toBe("open");
    expect(s.rows.find((r) => /azith/i.test(r.brand))?.flags.some((f) => f.kind === "lasa")).toBe(
      false,
    );
  });
});

describe("answer window fallback and reminder", () => {
  it("TICK opens the window after max(1 s, 60 ms per character) when the audio side never reports", () => {
    const s = asking();
    const wait = Math.max(1000, 60 * QUESTION.length);
    expect(s.answerFallbackAt).toBe(s.askedAt! + wait);
    const early = act(s, { type: "TICK", now: s.askedAt! + wait - 1 });
    expect(early.answerOpenAt).toBeNull();
    const late = act(s, { type: "TICK", now: s.askedAt! + wait });
    expect(late.answerOpenAt).toBe(s.askedAt! + wait);
    // and then a yes is honoured
    t = late.answerOpenAt!;
    const answered = say(late, "haan");
    expect(hasIbuprofen(answered)).toBe(false);
  });

  it("reminds once, 15 s after the window opened", () => {
    let s = asking();
    s = act(s, { type: "ANSWER_WINDOW_OPEN", now: t });
    const opened = s.answerOpenAt!;
    s = clearEffects(s);
    s = act(s, { type: "TICK", now: opened + REMINDER_AFTER_MS - 1 });
    expect(spokenTexts(s)).toEqual([]);
    s = act(s, { type: "TICK", now: opened + REMINDER_AFTER_MS });
    expect(spokenTexts(s)).toEqual([reminderPrompt("Ibuprofen")]);
    expect(spokenTexts(s)).toEqual(["Doctor, Ibuprofen is still on hold."]);
    expect(s.reminded).toBe(true);
    s = clearEffects(s);
    s = act(s, { type: "TICK", now: opened + 3 * REMINDER_AFTER_MS });
    expect(spokenTexts(s)).toEqual([]);
  });

  it("no reminder after any doctor utterance", () => {
    let s = asking();
    s = act(s, { type: "ANSWER_WINDOW_OPEN", now: t });
    const opened = s.answerOpenAt!;
    s = say(s, "hmm let me think");
    s = clearEffects(s);
    s = act(s, { type: "TICK", now: opened + 2 * REMINDER_AFTER_MS });
    expect(spokenTexts(s)).toEqual([]);
  });

  it("no reminder after a tap on another flag / finding", () => {
    let s = asking();
    s = act(s, { type: "ANSWER_WINDOW_OPEN", now: t });
    const opened = s.answerOpenAt!;
    s = act(s, { type: "DELETE_LINE", line: 99, now: t });
    s = act(s, { type: "RESOLVE_FLAG", flagId: "none", optionIndex: 0, now: t });
    s = clearEffects(s);
    s = act(s, { type: "TICK", now: opened + 2 * REMINDER_AFTER_MS });
    expect(spokenTexts(s)).toEqual([]);
  });
});

describe("one question per row", () => {
  function childWithCipro(): WorkflowState {
    let s = say(start(8), "Write parchi");
    s = say(s, "Tab Ciprofloxacin 500 BD for 5 days");
    return s;
  }

  it("fq-child + peds_unverified on the same row: exactly one question", () => {
    const s = childWithCipro();
    expect(s.rows[0]?.flags.map((f) => f.kind)).toContain("peds_unverified");
    expect(s.findings.some((f) => f.ruleId === "fq-child" && f.status === "open")).toBe(true);
    expect(spokenTexts(s).filter((x) => x.endsWith("?"))).toEqual([
      "Doctor, Ciprofloxacin is not recommended for an 8-year-old. Shall I drop it from the prescription?",
    ]);
    expect(s.announcedFlagIds).toEqual([]);
  });

  it("accepting drops the row with all its flags and leaves SAFETY_HOLD", () => {
    let s = childWithCipro();
    s = act(s, { type: "ANSWER_WINDOW_OPEN", now: t });
    s = clearEffects(s);
    s = say(s, "haan, hata do");
    expect(s.rows).toHaveLength(0);
    expect(s.stage).not.toBe("SAFETY_HOLD");
    expect(spokenTexts(s)).toEqual([
      "Dropped. If an antibiotic is needed, choose a non-quinolone.",
    ]);
  });

  it("overriding the finding then asks about the row's own flag", () => {
    let s = childWithCipro();
    s = act(s, { type: "ANSWER_WINDOW_OPEN", now: t });
    s = clearEffects(s);
    s = say(s, "no, culture sensitive only to cipro");
    expect(s.stage).toBe("SAFETY_HOLD");
    expect(spokenTexts(s)).toContain("Understood. Ciprofloxacin stays; your reason is logged.");
    expect(spokenTexts(s).some((x) => x.startsWith("Child patient."))).toBe(true);
  });
});

describe("resolveFindingAnswer", () => {
  it.each([
    ["yes", "accept"],
    ["Yeah", "accept"],
    ["haan", "accept"],
    ["haan, hata do", "accept"],
    ["haan bhai chalo", "accept"],
    ["ji haan", "accept"],
    ["theek hai", "accept"],
    ["OK, go ahead", "accept"],
    ["sure", "accept"],
    ["take it off", "accept"],
    ["kar do", "accept"],
    ["हाँ", "accept"],
    ["हां, हटा दो", "accept"],
    ["ठीक है", "accept"],
    ["except", "accept"],
    ["nahi", "override"],
    ["no", "override"],
    ["nope", "override"],
    ["mat karo", "override"],
    ["rehne do", "override"],
    ["keep it", "override"],
    ["नहीं", "override"],
    ["रहने दो", "override"],
  ])("%s -> %s", (text, decision) => {
    expect(resolveFindingAnswer(text)?.decision).toBe(decision);
  });

  it("extracts the reason after the no-word and strips 'because'", () => {
    expect(resolveFindingAnswer("no, platelets were normal yesterday")).toEqual({
      decision: "override",
      reason: "platelets were normal yesterday",
    });
    expect(resolveFindingAnswer("nahi kyunki platelets normal hain")).toEqual({
      decision: "override",
      reason: "platelets normal hain",
    });
    expect(resolveFindingAnswer("mat karo because allergy test negative")?.reason).toBe(
      "allergy test negative",
    );
    expect(resolveFindingAnswer("no")).toEqual({ decision: "override" });
  });

  it.each([
    "Tab Ibuprofen 400 BD for 3 days",
    "Azithromycin 500",
    "I will accept the risk later maybe",
    "notes for the patient",
    "okayama hospital",
    "haan but let me think about this for a few more minutes",
    "",
  ])("not an answer: %s", (text) => {
    expect(resolveFindingAnswer(text)).toBeNull();
  });

  it("documented tradeoff: ordinary speech starting with 'no' parses as an answer, so the reducer only consults it inside the window", () => {
    expect(resolveFindingAnswer("no fever since yesterday")?.decision).toBe("override");
    // outside the window (not yet open) it is NOT consumed: finding stays open, row stays
    const s = say(asking(), "no fever since yesterday");
    expect(dengue(s)?.status).toBe("open");
    expect(hasIbuprofen(s)).toBe(true);
  });
});
