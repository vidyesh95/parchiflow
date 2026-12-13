import { describe, expect, it } from "vitest";
import { workflowReducer } from "../reducer";
import { createInitialState } from "../initial";
import type { TranscriptLine } from "@/lib/clinical/types";
import { VOICE_CAST, castVoiceFor } from "@/data/voices";
import * as tts from "@/lib/audio/tts";

const translation = { lang: "hi-IN" as const, text: "सिर में दर्द है? बुखार है?" };
const doctor = (text: string, ts: number, id = `t${ts}`): TranscriptLine => ({
  id,
  speaker: "doctor",
  text,
  lang: "en-IN",
  ts,
  translation,
});

describe("display-only translation", () => {
  it("is kept on an UTTERANCE in LISTENING", () => {
    let s = workflowReducer(createInitialState(), { type: "START_CONSULT", now: 1 });
    s = workflowReducer(s, {
      type: "UTTERANCE",
      source: "simulator",
      line: doctor("Any headache?", 10),
    });
    expect(s.stage).toBe("LISTENING");
    expect(s.transcript.at(-1)?.translation).toEqual(translation);
  });

  it("never feeds symptoms: translation words are not analysed, text only", () => {
    let s = workflowReducer(createInitialState(), { type: "START_CONSULT", now: 1 });
    s = workflowReducer(s, {
      type: "UTTERANCE",
      source: "simulator",
      line: doctor("Any headache?", 10),
    });
    expect(s.symptoms).toEqual([]);
    const line = s.transcript.at(-1)!;
    // The gloss is computed from the (English) text, never from the Hindi translation.
    expect(line.gloss ?? "").not.toMatch(/सिर|बुखार/);
    // The same text without a translation produces the identical analysis.
    let s2 = workflowReducer(createInitialState(), { type: "START_CONSULT", now: 1 });
    s2 = workflowReducer(s2, {
      type: "UTTERANCE",
      source: "simulator",
      line: { ...doctor("Any headache?", 10), translation: undefined },
    });
    expect(s2.symptoms).toEqual(s.symptoms);
    expect(s2.transcript.at(-1)?.gloss).toEqual(line.gloss);
  });

  it("is kept on a new_patient command line", () => {
    let s = workflowReducer(createInitialState(), { type: "START_CONSULT", now: 1 });
    s = workflowReducer(s, { type: "UTTERANCE", source: "mic", line: doctor("New patient", 10) });
    expect(s.lastCommand).toBe("naya patient");
    expect(s.transcript[0]?.translation).toEqual(translation);
  });

  it("is kept in DICTATING", () => {
    let s = workflowReducer(createInitialState(), { type: "START_CONSULT", now: 1 });
    s = workflowReducer(s, { type: "UTTERANCE", source: "mic", line: doctor("Write parchi", 10) });
    expect(s.stage).toBe("DICTATING");
    s = workflowReducer(s, { type: "UTTERANCE", source: "mic", line: doctor("Any headache?", 20) });
    expect(s.stage).toBe("DICTATING");
    expect(s.transcript.at(-1)?.translation).toEqual(translation);
    expect(s.transcript.filter((l) => l.translation)).toHaveLength(2);
  });
});

describe("interpreter voice", () => {
  it("castVoiceFor resolves Shivani and honours a byLang override", () => {
    expect(VOICE_CAST.interpreter.provider).toBe("gnani");
    expect(castVoiceFor("interpreter", "kn-IN")).toBe("Shivani");
    expect(castVoiceFor("doctor", "hi-IN")).toBe("Rajeev");
    const cast = VOICE_CAST.interpreter;
    cast.byLang = { "ta-IN": "Anand" };
    try {
      expect(castVoiceFor("interpreter", "ta-IN")).toBe("Anand");
      expect(castVoiceFor("interpreter", "kn-IN")).toBe("Shivani");
    } finally {
      delete cast.byLang;
    }
  });

  it("browser fallback picks an installed voice of the line's language", () => {
    const v = (name: string, lang: string) => ({ name, lang }) as SpeechSynthesisVoice;
    const voices = [v("Lekha", "hi-IN"), v("Soumya", "kn-IN"), v("Daniel", "en-GB")];
    expect(tts.pickRoleVoice(voices, "kn-IN", "interpreter")?.name).toBe("Soumya");
    expect(tts.pickRoleVoice(voices, "hi-IN", "interpreter")?.name).toBe("Lekha");
  });
});

describe("ATTACH_TRANSLATION", () => {
  const withLine = () => {
    let s = workflowReducer(createInitialState(), { type: "START_CONSULT", now: 1 });
    s = workflowReducer(s, {
      type: "UTTERANCE",
      source: "mic",
      line: { id: "ln_a", speaker: "doctor", text: "Any headache?", lang: "en-IN", ts: 10 },
    });
    return s;
  };

  it("sets the translation on the matching line and changes nothing else", () => {
    const s = withLine();
    const next = workflowReducer(s, { type: "ATTACH_TRANSLATION", id: "ln_a", translation });
    expect(next.transcript.find((l) => l.id === "ln_a")?.translation).toEqual(translation);
    expect({ ...next, transcript: [] }).toEqual({ ...s, transcript: [] });
    expect(next.transcript[0]).toEqual({ ...s.transcript[0], translation });
  });

  it("is a no-op (same state object) for a missing id", () => {
    const s = withLine();
    expect(workflowReducer(s, { type: "ATTACH_TRANSLATION", id: "nope", translation })).toBe(s);
  });
});

describe("speakerFixed", () => {
  const start = () => workflowReducer(createInitialState(), { type: "START_CONSULT", now: 1 });

  it("keeps an explicit patient speaker on a mic line only when opted in", () => {
    const line: TranscriptLine = {
      id: "ln_p",
      speaker: "patient",
      text: "Any headache?",
      lang: "en-IN",
      ts: 10,
    };
    const plain = workflowReducer(start(), { type: "UTTERANCE", source: "mic", line });
    const fixed = workflowReducer(start(), {
      type: "UTTERANCE",
      source: "mic",
      line,
      speakerFixed: true,
    });
    expect(plain.transcript.at(-1)?.speaker).toBe("doctor");
    expect(fixed.transcript.at(-1)?.speaker).toBe("patient");
  });
});
