import { describe, expect, it } from "vitest";
import { TTS_PHRASES } from "@/data/tts-phrases";
import type { LangCode } from "@/lib/clinical/types";
import { findingPrompt } from "@/lib/clinical/second-opinion";
import { composeExplain } from "@/lib/explain/compose";
import { decodeExplain } from "@/lib/explain/codec";

/*
 * Drift guard: data/tts-phrases.ts holds literal copies of the strings the stage demo speaks,
 * because the prewarm script runs under plain node and cannot import @/ modules. If any wording
 * changes here, this test fails until the phrase is updated and `pnpm tts:prewarm` is re-run.
 */

const EXPLAIN_FRAGMENTS: { fragment: string; lang: LangCode }[] = [
  { fragment: "p=dengue&l=hi&m=dolo-650:tds:5:af", lang: "hi-IN" },
  { fragment: "p=dengue&l=mr&m=dolo-650:tds:5:af", lang: "mr-IN" },
  { fragment: "p=dengue&l=en&m=dolo-650:tds:5:af", lang: "en-IN" },
];

function expectedPhrases(): { text: string; lang: LangCode }[] {
  const out: { text: string; lang: LangCode }[] = [];
  for (const { fragment, lang } of EXPLAIN_FRAGMENTS) {
    const payload = decodeExplain(fragment);
    if (!payload) throw new Error(`fragment did not decode: ${fragment}`);
    for (const text of composeExplain(payload).spokenChunks) out.push({ text, lang });
  }
  return out;
}

describe("TTS_PHRASES drift guard", () => {
  it("contains every stage-demo explainer chunk verbatim as a role-less phrase (text + lang)", () => {
    const missing = expectedPhrases().filter(
      (want) => !TTS_PHRASES.some((p) => !p.role && p.text === want.text && p.lang === want.lang),
    );
    expect(missing).toEqual([]);
  });

  it("contains the Second Opinion prompt verbatim as an assistant phrase", () => {
    const text = findingPrompt({ ruleId: "dengue-nsaid", title: "" }, "Ibuprofen");
    expect(TTS_PHRASES.some((p) => p.role === "assistant" && p.text === text && p.lang === "en-IN")).toBe(true);
  });
});
