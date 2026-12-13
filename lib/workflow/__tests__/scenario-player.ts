import { SCENARIOS, type Scenario } from "@/data/scenarios";
import { detectLang } from "@/lib/clinical/lang-detect";
import type { TranscriptLine } from "@/lib/clinical/types";
import { createInitialState } from "../initial";
import { workflowReducer } from "../reducer";
import type { WorkflowState } from "../types";

/**
 * Plays a scenario through the real reducer the way ParchiCockpit + useSimulator do:
 * NEW_PATIENT + SET_PATIENT, then per line a FILTERED (noise) or UTTERANCE (lang detected
 * from the text). Before a line, if the assistant asked a question that is still waiting for
 * its answer window, the window is opened with the question's effect id, which is what the
 * audio side dispatches when the spoken question ends. Delays are ignored.
 */
export function playScenario(id: Scenario["id"]): { scenario: Scenario; snaps: WorkflowState[] } {
  const scenario = SCENARIOS.find((s) => s.id === id);
  if (!scenario) throw new Error(`${id} scenario missing`);

  const { lang: _scenarioLang, ...patient } = scenario.patient;
  let now = 1_000_000;
  let state = workflowReducer(createInitialState(), { type: "NEW_PATIENT", now });
  state = workflowReducer(state, {
    type: "SET_PATIENT",
    patch: { weightKg: undefined, ...patient },
  });

  const snaps: WorkflowState[] = [];
  scenario.lines.forEach((l, i) => {
    now += l.delayMs;
    // The hook consumes (speaks/runs) pending effects before the next line.
    if (state.effects.length > 0)
      state = workflowReducer(state, { type: "ACK_EFFECTS", ids: state.effects.map((e) => e.id) });
    if (state.askedEffectId && state.answerOpenAt === null) {
      state = workflowReducer(state, {
        type: "ANSWER_WINDOW_OPEN",
        effectId: state.askedEffectId,
        now,
      });
    }
    const line: TranscriptLine = {
      id: `${id}${i}`,
      speaker: l.speaker,
      text: l.noise ? `[${l.noise.label}]` : l.text,
      lang: l.noise ? l.lang : detectLang(l.text).lang,
      ts: now,
      ...(l.noise ? { filtered: "noise-gate" as const, peakDb: l.noise.peakDb } : {}),
    };
    state = l.noise
      ? workflowReducer(state, { type: "FILTERED", line })
      : workflowReducer(state, { type: "UTTERANCE", line, source: "simulator" });
    snaps.push(state);
  });
  return { scenario, snaps };
}

export const spokenTexts = (s: WorkflowState): string[] =>
  s.effects.flatMap((e) => (e.type === "speak" ? [e.text] : []));

export const questions = (s: WorkflowState): string[] =>
  spokenTexts(s).filter((x) => x.startsWith("Doctor, ") && x.endsWith("?"));

export const openFlags = (s: WorkflowState) => s.rows.flatMap((r) => r.flags);
