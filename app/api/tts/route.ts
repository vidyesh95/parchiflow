import { z } from "zod";
import { LangCodeSchema } from "@/lib/clinical/schemas";
import { getGeminiConfig, getGeminiTtsConfig } from "@/lib/env";
import { checkRateLimit, getClientIp } from "@/lib/llm/rate-limit";

const TIMEOUT_MS = 4000;
const DEFAULT_SAMPLE_RATE = 24000;
const STYLE_PREFIX = "";

const TtsRequestSchema = z.object({
  text: z.string().min(1).max(400),
  lang: LangCodeSchema,
});

type LocalReason = "no_key" | "rate_limited" | "timeout" | "error" | "invalid";

type TtsResponse =
  | { source: "local"; reason: LocalReason }
  | { source: "gemini"; pcmBase64: string; sampleRate: number; latencyMs: number };

function respond(body: TtsResponse): Response {
  // Always 200: the browser voice is the fallback, so the demo never looks broken.
  return Response.json(body, { status: 200, headers: { "cache-control": "no-store" } });
}

function isTimeout(err: unknown): boolean {
  return err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError");
}

function parseRate(mimeType: unknown): number {
  const m = typeof mimeType === "string" ? /rate=(\d+)/i.exec(mimeType) : null;
  const rate = m ? Number(m[1]) : DEFAULT_SAMPLE_RATE;
  return rate >= 8000 && rate <= 48000 ? rate : DEFAULT_SAMPLE_RATE;
}

interface GeminiPart {
  inlineData?: { mimeType?: string; data?: string };
}

export async function POST(request: Request): Promise<Response> {
  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return respond({ source: "local", reason: "invalid" });
  }

  const parsed = TtsRequestSchema.safeParse(json);
  if (!parsed.success) return respond({ source: "local", reason: "invalid" });

  const cfg = getGeminiConfig();
  if (!cfg.available) return respond({ source: "local", reason: "no_key" });

  // Separate per-IP bucket from /api/analyze so spoken prompts can't starve analysis.
  if (!checkRateLimit(`tts:${getClientIp(request.headers)}`, Date.now())) {
    return respond({ source: "local", reason: "rate_limited" });
  }

  const { model, voice } = getGeminiTtsConfig();
  const started = Date.now();
  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
      {
        method: "POST",
        headers: { "content-type": "application/json", "x-goog-api-key": cfg.apiKey },
        body: JSON.stringify({
          contents: [{ parts: [{ text: STYLE_PREFIX + parsed.data.text }] }],
          generationConfig: {
            responseModalities: ["AUDIO"],
            speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } } },
          },
        }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      },
    );
    if (!res.ok) {
      // oxlint-disable-next-line no-console -- server-side diagnostic, status only
      console.warn(`[tts] Gemini fallback: status ${res.status}`);
      return respond({ source: "local", reason: "error" });
    }

    const data = (await res.json()) as {
      candidates?: { content?: { parts?: GeminiPart[] } }[];
    };
    const parts = data.candidates?.[0]?.content?.parts ?? [];
    const audio = parts.find((p) => typeof p.inlineData?.data === "string" && p.inlineData.data);
    if (!audio?.inlineData?.data) return respond({ source: "local", reason: "invalid" });

    return respond({
      source: "gemini",
      pcmBase64: audio.inlineData.data,
      sampleRate: parseRate(audio.inlineData.mimeType),
      latencyMs: Date.now() - started,
    });
  } catch (err) {
    if (isTimeout(err)) return respond({ source: "local", reason: "timeout" });
    if (err instanceof SyntaxError) return respond({ source: "local", reason: "invalid" });
    return respond({ source: "local", reason: "error" });
  }
}
