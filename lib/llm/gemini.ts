import {
  LlmAnalysisSchema,
  type AnalyzeRequest,
  type LlmAnalysisParsed,
} from "@/lib/clinical/schemas";
import { SYSTEM_PROMPT, buildUserPrompt } from "./prompt";

export type GeminiCfg = { apiKey: string; model: string };

export class GeminiHttpError extends Error {
  constructor(public readonly status: number) {
    super(`Gemini request failed with status ${status}`);
    this.name = "GeminiHttpError";
  }
}

const str = { type: "STRING" } as const;
const strNullable = { type: "STRING", nullable: true } as const;
const intNullable = { type: "INTEGER", nullable: true } as const;

/** OpenAPI-subset schema mirroring LlmAnalysisSchema. */
export const GEMINI_RESPONSE_SCHEMA = {
  type: "OBJECT",
  properties: {
    speaker: { type: "STRING", enum: ["doctor", "patient"] },
    gloss: strNullable,
    symptoms: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          key: str,
          term: str,
          source: str,
          durationDays: intNullable,
          negated: { type: "BOOLEAN" },
        },
        required: ["key", "term", "source", "durationDays", "negated"],
      },
    },
    askedKeys: { type: "ARRAY", items: str },
    diagnosis: strNullable,
    rxRows: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          rawText: str,
          drugName: str,
          strengthMg: { type: "NUMBER", nullable: true },
          frequency: {
            type: "STRING",
            nullable: true,
            enum: ["OD", "BD", "TDS", "QID", "HS", "SOS", "STAT", "WEEKLY"],
          },
          durationDays: intNullable,
          meal: {
            type: "STRING",
            nullable: true,
            enum: ["after_food", "before_food", "empty_stomach", "any"],
          },
        },
        required: ["rawText", "drugName", "strengthMg", "frequency", "durationDays", "meal"],
      },
    },
    labs: { type: "ARRAY", items: str },
    advice: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: { spoken: str, en: str },
        required: ["spoken", "en"],
      },
    },
  },
  required: ["speaker", "gloss", "symptoms", "askedKeys", "diagnosis", "rxRows", "labs", "advice"],
} as const;

type GeminiResponseBody = {
  candidates?: { content?: { parts?: { text?: string }[] } }[];
};

export async function analyzeWithGemini(
  req: AnalyzeRequest,
  cfg: GeminiCfg,
  signal: AbortSignal,
): Promise<LlmAnalysisParsed> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(cfg.model)}:generateContent`;
  const res = await fetch(url, {
    method: "POST",
    signal,
    headers: { "x-goog-api-key": cfg.apiKey, "content-type": "application/json" },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
      contents: [{ role: "user", parts: [{ text: buildUserPrompt(req) }] }],
      generationConfig: {
        responseMimeType: "application/json",
        responseSchema: GEMINI_RESPONSE_SCHEMA,
        temperature: 0.1,
      },
    }),
  });

  if (!res.ok) throw new GeminiHttpError(res.status);

  const body = (await res.json()) as GeminiResponseBody;
  const text = body.candidates?.[0]?.content?.parts?.[0]?.text;
  if (typeof text !== "string") throw new SyntaxError("Gemini response had no text part");

  return LlmAnalysisSchema.parse(JSON.parse(text));
}
