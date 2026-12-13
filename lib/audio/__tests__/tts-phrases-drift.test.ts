import { describe, expect, it } from "vitest";
import { TTS_PHRASES } from "@/data/tts-phrases";
import type { LangCode } from "@/lib/clinical/types";
import { misheardPrompt } from "@/lib/clinical/safety";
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

const hasAssistant = (text: string) =>
  TTS_PHRASES.some((p) => p.role === "assistant" && p.text === text && p.lang === "en-IN");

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

  it("contains the Second Opinion prompt (drop only, no alternative offered) verbatim as an assistant phrase", () => {
    const text = findingPrompt({ ruleId: "dengue-nsaid", title: "" }, "Ibuprofen", {
      age: 34,
      rxMolecules: ["paracetamol"],
    });
    expect(text).toBe(
      "Doctor, Ibuprofen may worsen bleeding in suspected dengue. Shall I drop Ibuprofen?",
    );
    expect(hasAssistant(text)).toBe(true);
  });

  it("contains the child-mother question (drop only, never a zinc swap) verbatim as an assistant phrase", () => {
    const text = findingPrompt({ ruleId: "fq-child", title: "" }, "Ciprofloxacin", {
      age: 6,
      rxMolecules: ["paracetamol", "ors"],
      scope: {
        symptoms: [{ key: "diarrhoea", negated: false }],
        differentials: [],
        diagnosis: null,
      },
    });
    expect(text).toBe(
      "Doctor, Ciprofloxacin is not recommended for a 6-year-old. Shall I drop Ciprofloxacin?",
    );
    expect(hasAssistant(text)).toBe(true);
  });

  it("contains the misheard prompt and the drop / noted acks verbatim, and no swap or add acks", () => {
    expect(hasAssistant(misheardPrompt(2, ["Dolo 650"]))).toBe(true);
    expect(hasAssistant("Dropped.")).toBe(true);
    expect(hasAssistant("Dropped. If an antibiotic is needed, choose a non-quinolone.")).toBe(true);
    expect(hasAssistant("Noted.")).toBe(true);
    expect(TTS_PHRASES.some((p) => p.text.startsWith("Swapped."))).toBe(false);
    expect(TTS_PHRASES.some((p) => /replace it with/.test(p.text))).toBe(false);
  });
});
