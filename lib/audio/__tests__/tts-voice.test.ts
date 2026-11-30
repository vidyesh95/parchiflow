import { describe, expect, it } from "vitest";
import { pickVoice } from "@/lib/audio/tts";

function v(name: string, lang: string, localService = true): SpeechSynthesisVoice {
  return { name, lang, localService, default: false, voiceURI: name } as SpeechSynthesisVoice;
}

describe("pickVoice", () => {
  it("prefers a Google voice over a compact system voice", () => {
    const voices = [v("Albert", "en-IN"), v("Google UK English Female", "en-IN", false)];
    expect(pickVoice(voices, "en-IN")?.name).toBe("Google UK English Female");
  });

  it("prefers an Online (Natural) voice", () => {
    const voices = [
      v("Google English", "en-IN", false),
      v("Microsoft Neerja Online (Natural) - English (India)", "en-IN", false),
      v("Rishi", "en-IN"),
    ];
    expect(pickVoice(voices, "en-IN")?.name).toContain("Natural");
  });

  it("keeps lang tier order: exact hi-IN basic voice beats an en Google voice", () => {
    const voices = [v("Google US English", "en-US", false), v("Lekha", "hi-IN")];
    expect(pickVoice(voices, "hi-IN")?.name).toBe("Lekha");
  });

  it("falls back to en-IN, then any en, when the language is missing", () => {
    const voices = [v("Daniel", "en-GB"), v("Rishi", "en-IN")];
    expect(pickVoice(voices, "mr-IN")?.name).toBe("Rishi");
    expect(pickVoice([v("Daniel", "en-GB")], "ta-IN")?.name).toBe("Daniel");
  });

  it("returns null on an empty list", () => {
    expect(pickVoice([], "en-IN")).toBeNull();
  });
});
