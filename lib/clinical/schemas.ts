import { z } from "zod";

/**
 * Zod schemas for the /api/analyze contract. Gemini output is validated with
 * these before it reaches the reducer; LLM rows ALWAYS re-run through the
 * deterministic safety validator client-side.
 */

export const LangCodeSchema = z.enum([
  "en-IN",
  "hi-IN",
  "mr-IN",
  "ta-IN",
  "gu-IN",
  "te-IN",
  "kn-IN",
  "ml-IN",
]);
export const FrequencySchema = z.enum(["OD", "BD", "TDS", "QID", "HS", "SOS", "STAT", "WEEKLY"]);
export const MealSchema = z.enum(["after_food", "before_food", "empty_stomach", "any"]);

export const AnalyzeRequestSchema = z.object({
  mode: z.enum(["conversation", "dictation"]),
  text: z.string().min(1).max(2000),
  lang: LangCodeSchema,
  /** Recent transcript for context (last ~10 lines). */
  context: z.array(z.string().max(500)).max(20).default([]),
});
export type AnalyzeRequest = z.infer<typeof AnalyzeRequestSchema>;

export const LlmSymptomSchema = z.object({
  key: z.string(),
  term: z.string(),
  source: z.string(),
  durationDays: z.number().int().positive().nullable(),
  negated: z.boolean(),
});

export const LlmRxRowSchema = z.object({
  rawText: z.string(),
  drugName: z.string(),
  strengthMg: z.number().positive().nullable(),
  /** null = the doctor did not say; the merge falls back to the local parser's "not said" default. */
  frequency: FrequencySchema.nullable(),
  durationDays: z.number().int().positive().nullable(),
  meal: MealSchema.nullable(),
});

export const LlmAnalysisSchema = z.object({
  speaker: z.enum(["doctor", "patient"]),
  gloss: z.string().nullable(),
  symptoms: z.array(LlmSymptomSchema),
  askedKeys: z.array(z.string()),
  diagnosis: z.string().nullable(),
  rxRows: z.array(LlmRxRowSchema),
  labs: z.array(z.string()),
  /** Dictation only: patient instructions, as spoken and as a short English gloss. */
  advice: z.array(z.object({ spoken: z.string(), en: z.string() })).default([]),
});
/** Input side: `advice` is optional so older fixtures / responses without it still type-check. */
export type LlmAnalysis = z.input<typeof LlmAnalysisSchema>;
/** Parsed side: `advice` always present. */
export type LlmAnalysisParsed = z.output<typeof LlmAnalysisSchema>;

export const AnalyzeResponseSchema = z.discriminatedUnion("source", [
  z.object({ source: z.literal("gemini"), analysis: LlmAnalysisSchema, latencyMs: z.number() }),
  z.object({
    source: z.literal("local"),
    reason: z.enum(["no_key", "timeout", "invalid", "rate_limited", "error"]),
  }),
]);
export type AnalyzeResponse = z.infer<typeof AnalyzeResponseSchema>;
