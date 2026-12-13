/**
 * Voice cast for every speaking role. Swappable: change a voice here, bump
 * CAST_VERSION, re-run `pnpm tts:prewarm`. No `@/` imports — the prewarm
 * script loads this file under plain `node --experimental-strip-types`.
 */
import type { VoiceRole } from "../lib/contracts.ts";
import type { LangCode } from "../lib/clinical/types.ts";

export const CAST_VERSION = 1;

export interface BrowserVoiceHint {
  /** BCP-47 language preferred for the browser fallback voice. */
  lang: string;
  /** Substrings of SpeechSynthesisVoice.name, best first. */
  nameHints: string[];
  pitch: number;
  rate: number;
}

export interface VoiceCast {
  provider: "gnani" | "gemini";
  voice: string;
  /** Per-language Gnani voice override; falls back to `voice`. Use castVoiceFor(). */
  byLang?: Partial<Record<LangCode, string>>;
  /** Gnani speed (0.8 | 1.0 | 1.2). */
  speed?: number;
  /** Gemini natural-language style instruction, prepended to the text. */
  style?: string;
  browser: BrowserVoiceHint;
}

const EN_IN_MALE = ["Rishi", "Google UK English Male", "Male"];
const HI_FEMALE = ["Lekha", "Google हिन्दी", "Female"];
const HI_MALE = ["Google हिन्दी", "Male"];

export const VOICE_CAST: Record<VoiceRole, VoiceCast> = {
  assistant: {
    provider: "gemini",
    voice: "Charon",
    style:
      "Speak in a calm, precise, warm British English accent, like a composed AI assistant helping a doctor. Measured pace, clear diction:",
    browser: {
      lang: "en-GB",
      nameHints: ["Daniel", "Google UK English Male", "Arthur", "Oliver"],
      pitch: 0.9,
      rate: 1.0,
    },
  },
  doctor: {
    provider: "gnani",
    voice: "Rajeev",
    browser: { lang: "en-IN", nameHints: EN_IN_MALE, pitch: 1.0, rate: 1.0 },
  },
  patient_m: {
    provider: "gnani",
    voice: "Rakesh",
    browser: { lang: "hi-IN", nameHints: HI_MALE, pitch: 0.95, rate: 0.95 },
  },
  patient_f: {
    provider: "gnani",
    voice: "Neelam",
    browser: { lang: "hi-IN", nameHints: HI_FEMALE, pitch: 1.0, rate: 0.95 },
  },
  elder_m: {
    provider: "gnani",
    voice: "Mahendra",
    speed: 0.8,
    browser: { lang: "hi-IN", nameHints: HI_MALE, pitch: 0.8, rate: 0.85 },
  },
  parent_f: {
    provider: "gnani",
    voice: "Sneha",
    browser: { lang: "hi-IN", nameHints: HI_FEMALE, pitch: 1.05, rate: 1.0 },
  },
  parent_m: {
    provider: "gnani",
    voice: "Vinod",
    browser: { lang: "hi-IN", nameHints: HI_MALE, pitch: 0.95, rate: 1.0 },
  },
  child: {
    provider: "gemini",
    voice: "Leda",
    style:
      "Speak like a shy six-year-old Indian girl talking to her doctor, small soft voice, in Hindi:",
    browser: { lang: "hi-IN", nameHints: HI_FEMALE, pitch: 1.6, rate: 1.05 },
  },
  // Female interpreter: speaks the doctor's English question in the patient's language. The
  // line's own lang is passed at speak time, so the browser hint only carries neutral name hints.
  interpreter: {
    provider: "gnani",
    voice: "Shivani",
    browser: { lang: "hi-IN", nameHints: ["Lekha", "Female", "Google"], pitch: 1.05, rate: 0.95 },
  },
};

/** Gnani voice for a role speaking `lang`: the role's per-language override, else its cast voice. */
export function castVoiceFor(role: VoiceRole, lang: string): string {
  const cast = VOICE_CAST[role];
  return cast.byLang?.[lang as LangCode] ?? cast.voice;
}

/** Voice role for the patient side from demographics, unless a line says parent/child. */
export function patientVoiceRole(
  patient: { age: number | null; sex: "M" | "F" | "O" | null },
  lineRole?: "parent" | "child",
): VoiceRole {
  if (lineRole === "child") return "child";
  if (lineRole === "parent") return "parent_f";
  const age = patient.age ?? 30;
  if (age < 13) return "child";
  if (patient.sex === "F") return "patient_f";
  return age >= 60 ? "elder_m" : "patient_m";
}
