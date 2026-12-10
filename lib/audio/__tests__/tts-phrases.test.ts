import { describe, expect, it } from "vitest";
import { TTS_PHRASES } from "@/data/tts-phrases";
import { COMMIT_PROMPT, REVIEW_PROMPT } from "@/lib/workflow/reducer";

describe("TTS_PHRASES", () => {
  it("contains the spoken workflow prompts verbatim", () => {
    const texts = TTS_PHRASES.map((p) => p.text);
    expect(texts).toContain(COMMIT_PROMPT);
    expect(texts).toContain(REVIEW_PROMPT);
  });
});
