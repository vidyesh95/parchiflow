import { describe, expect, it } from "vitest";
import { isEchoOf } from "@/lib/audio/tts";

const PROMPT = "Doctor, did you mean Azithromycin 500 mg or Erythromycin?";

describe("isEchoOf", () => {
  it("a one-word answer naming a drug from the prompt is not echo", () => {
    expect(isEchoOf("Azithromycin", PROMPT)).toBe(false);
  });
  it("a short Hindi answer is not echo", () => {
    expect(isEchoOf("haan hata do", PROMPT)).toBe(false);
  });
  it("a short answer with 2 shared tokens is still not echo (needs >= 3)", () => {
    expect(isEchoOf("Azithromycin 500", PROMPT)).toBe(false);
  });
  it("a full re-recognition of the prompt is echo", () => {
    expect(isEchoOf("doctor did you mean azithromycin 500 mg or erythromycin", PROMPT)).toBe(true);
  });
  it("a partial but mostly-matching re-recognition is echo", () => {
    expect(isEchoOf("did you mean azithromycin 500", PROMPT)).toBe(true);
  });
  it("a long real answer that merely contains prompt words is not echo (ratio < 0.6)", () => {
    expect(
      isEchoOf("no I meant azithromycin 500 mg but please also add paracetamol after food", PROMPT),
    ).toBe(false);
  });
  it("handles Devanagari tokens and empty input", () => {
    expect(isEchoOf("", PROMPT)).toBe(false);
    expect(isEchoOf("दवा बदल दो", "दवा बदल दो कृपया")).toBe(true);
  });
});
