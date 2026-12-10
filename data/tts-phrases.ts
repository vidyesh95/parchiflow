import type { TtsRequest } from "@/lib/contracts";

/**
 * Phrases pre-rendered by `pnpm tts:prewarm` into public/audio/<key>.mp3 so the live demo
 * plays them with zero API calls. Plain-node loadable: type-only imports, no `@/` at runtime.
 */
export const TTS_PHRASES: TtsRequest[] = [
  // Spoken workflow prompts: keep in sync with lib/workflow/reducer.ts (a test enforces it).
  { text: "Parchi ready. Printing now.", lang: "en-IN" }, // COMMIT_PROMPT
  { text: "Parchi ready for review.", lang: "en-IN" }, // REVIEW_PROMPT

  // TODO: placeholders for the Ramesh demo. Replace with the Family Explainer composer's
  // actual output (exact text, lang, voice) once it is final; the cache key is per exact text.
  { text: "रमेश जी, यह दवा सुबह और रात को खाने के बाद लें।", lang: "hi-IN" },
  { text: "रमेश, ही गोळी सकाळी आणि रात्री जेवणानंतर घ्या.", lang: "mr-IN" },
];
