import { analyzeWithGemini } from "@/lib/llm/gemini";
import { getGeminiConfig } from "@/lib/env";
import { createInitialState } from "@/lib/workflow/initial";
import { workflowReducer } from "@/lib/workflow/reducer";
import { fromState, verifyGrounding } from "@/lib/verify";
import type { ClinicalCase, EvalCase, EvalReport } from "./types";

/**
 * Optional Gemini pass (only with GEMINI_API_KEY and the --gemini flag; never
 * required). Replays each clinical case, sends every doctor line to Gemini,
 * merges the answers through the real reducer (APPLY_LLM, so the local safety
 * engine still re-validates), then measures how many Gemini-sourced checks the
 * grounding verifier could NOT trace to doctor speech.
 */
export async function runGemini(
  cases: EvalCase[],
): Promise<
  EvalReport["gemini"] & {
    geminiRows?: number;
    ungroundedGeminiChecks?: number;
    geminiChecks?: number;
  }
> {
  const cfg = getGeminiConfig();
  if (!cfg.available) return { ran: false, reason: "GEMINI_API_KEY not set" };
  let rows = 0;
  let checks = 0;
  let ungrounded = 0;
  for (const c of cases.filter((x): x is ClinicalCase => x.category === "clinical")) {
    let state = workflowReducer(createInitialState(), {
      type: "SET_PATIENT",
      patch: c.input.patient,
    });
    let ts = 1_000_000;
    for (const [i, l] of c.input.lines.entries()) {
      ts += 2000;
      state = workflowReducer(state, {
        type: "UTTERANCE",
        line: { id: `g${i}`, speaker: l.speaker, text: l.text, lang: l.lang ?? "en-IN", ts },
        source: "simulator",
      });
    }
    const analyses = await Promise.all(
      c.input.lines
        .filter((x) => x.speaker === "doctor")
        .map(
          (l) =>
            analyzeWithGemini(
              { mode: "dictation", text: l.text, lang: l.lang ?? "en-IN", context: [] },
              { apiKey: cfg.apiKey, model: cfg.model },
              AbortSignal.timeout(8000),
            ).catch(() => null), // a failed call is simply a local-only line
        ),
    );
    for (const analysis of analyses) {
      if (analysis)
        state = workflowReducer(state, {
          type: "APPLY_LLM",
          analysis,
          mode: "dictation",
          now: ts + 500,
        });
    }
    const geminiRows = state.rows.filter((r) => r.source === "gemini");
    rows += geminiRows.length;
    const g = verifyGrounding(fromState(state));
    for (const k of g.checks) {
      if (!geminiRows.some((r) => r.id === k.rowId)) continue;
      checks++;
      if (!k.ok) ungrounded++;
    }
  }
  return { ran: true, geminiRows: rows, geminiChecks: checks, ungroundedGeminiChecks: ungrounded };
}
