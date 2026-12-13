import { describe, expect, it } from "vitest";
import { TTS_PHRASES, simulatorPhrases } from "@/data/tts-phrases";
import {
  COMMIT_PROMPT,
  REVIEW_PROMPT,
  START_PROMPT,
  commitPrompt,
  reminderPrompt,
} from "@/lib/workflow/reducer";
import { normalizeTtsText, ttsCacheKey } from "@/lib/audio/tts-key";

const assistant = TTS_PHRASES.filter((p) => p.role === "assistant").map((p) => p.text);

describe("TTS_PHRASES", () => {
  it("contains the spoken workflow prompts verbatim as assistant phrases", () => {
    expect(assistant).toContain(COMMIT_PROMPT);
    expect(assistant).toContain(REVIEW_PROMPT);
    expect(assistant).toContain(START_PROMPT);
    expect(assistant).toContain(commitPrompt("hi-IN"));
    expect(assistant).toContain(commitPrompt("mr-IN"));
    expect(assistant).toContain(reminderPrompt("Ibuprofen"));
    expect(assistant).toContain(reminderPrompt("Ciprofloxacin"));
  });

  it("keeps the explainer phrases role-less so /explain keeps its legacy keys", () => {
    const roleless = TTS_PHRASES.filter((p) => !p.role);
    expect(roleless).toHaveLength(3);
    expect(roleless.map((p) => p.lang).toSorted()).toEqual(["en-IN", "hi-IN", "mr-IN"]);
  });

  it("has no duplicate cache keys across assistant, explainer and simulator phrases", () => {
    const keys = [...TTS_PHRASES, ...simulatorPhrases()].map((p) =>
      ttsCacheKey({ text: normalizeTtsText(p.text), lang: p.lang, role: p.role }),
    );
    expect(new Set(keys).size).toBe(keys.length);
  });
});
