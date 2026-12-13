import { z } from "zod";
import {
  AnalyzeRequestSchema,
  AnalyzeResponseSchema,
  type AnalyzeResponse,
} from "@/lib/clinical/schemas";
import { getGeminiConfig } from "@/lib/env";
import { analyzeWithGemini } from "@/lib/llm/gemini";
import { checkRateLimit, getClientIp } from "@/lib/llm/rate-limit";

const TIMEOUT_MS = 4000;

function respond(body: AnalyzeResponse): Response {
  // Always 200: the public demo must never look broken.
  return Response.json(AnalyzeResponseSchema.parse(body), {
    status: 200,
    headers: { "cache-control": "no-store" },
  });
}

function isTimeout(err: unknown): boolean {
  return err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError");
}

export async function POST(request: Request): Promise<Response> {
  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return respond({ source: "local", reason: "invalid" });
  }

  const parsed = AnalyzeRequestSchema.safeParse(json);
  if (!parsed.success) return respond({ source: "local", reason: "invalid" });

  const cfg = getGeminiConfig();
  if (!cfg.available) return respond({ source: "local", reason: "no_key" });

  if (!checkRateLimit(getClientIp(request.headers), Date.now())) {
    return respond({ source: "local", reason: "rate_limited" });
  }

  const started = Date.now();
  try {
    const analysis = await analyzeWithGemini(
      parsed.data,
      { apiKey: cfg.apiKey, model: cfg.model },
      AbortSignal.timeout(TIMEOUT_MS),
    );
    return respond({ source: "gemini", analysis, latencyMs: Date.now() - started });
  } catch (err) {
    if (isTimeout(err)) return respond({ source: "local", reason: "timeout" });
    if (err instanceof z.ZodError || err instanceof SyntaxError) {
      return respond({ source: "local", reason: "invalid" });
    }
    // Status only (e.g. "Gemini request failed with status 400"); never the key.
    // oxlint-disable-next-line no-console -- server-side diagnostic, status only
    console.warn(
      "[analyze] Gemini fallback:",
      err instanceof Error ? err.message : "unknown error",
    );
    return respond({ source: "local", reason: "error" });
  }
}
