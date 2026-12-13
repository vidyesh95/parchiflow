import { z } from "zod";
import { LangCodeSchema } from "@/lib/clinical/schemas";
import { getGeminiConfig } from "@/lib/env";
import { checkRateLimit, getClientIp } from "@/lib/llm/rate-limit";
import {
  buildTranslatePrompt,
  buildTransliteratePrompt,
  cleanTranslation,
  MAX_TRANSLATE_CHARS,
  needsNativeScript,
} from "@/lib/interpreter/translate";

const TIMEOUT_MS = 4500;
const CACHE_MAX = 64;

const RequestSchema = z.object({
  text: z.string().trim().min(1).max(MAX_TRANSLATE_CHARS),
  from: LangCodeSchema,
  to: LangCodeSchema,
});

type Body =
  | { text: string }
  | { text: null; reason: "invalid" | "no_key" | "rate_limited" | "timeout" | "error" };

/** Tiny in-memory LRU (Map keeps insertion order). */
const cache = new Map<string, string>();
function cacheGet(key: string): string | undefined {
  const hit = cache.get(key);
  if (hit === undefined) return undefined;
  cache.delete(key);
  cache.set(key, hit);
  return hit;
}
function cacheSet(key: string, value: string): void {
  cache.delete(key);
  cache.set(key, value);
  if (cache.size > CACHE_MAX) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
}

function respond(body: Body): Response {
  // Always 200: the interpreter fails silently, the demo must never look broken.
  return Response.json(body, { status: 200, headers: { "cache-control": "no-store" } });
}

function isTimeout(err: unknown): boolean {
  return err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError");
}

type GeminiBody = {
  candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] } }[];
};

/** Warm-up ping (no Gemini call): the cockpit hits it when the interpreter is switched on so the
 * first real translation doesn't pay a cold start (dev compile / serverless boot). */
export function GET(): Response {
  return new Response(null, { status: 204, headers: { "cache-control": "no-store" } });
}

export async function POST(request: Request): Promise<Response> {
  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return respond({ text: null, reason: "invalid" });
  }
  const parsed = RequestSchema.safeParse(json);
  if (!parsed.success) return respond({ text: null, reason: "invalid" });
  const { text, from, to } = parsed.data;
  // Same language: nothing to do, unless a non-Latin language was written in Latin letters.
  const translit = from === to;
  if (translit && !needsNativeScript(text, to)) return respond({ text });

  const cfg = getGeminiConfig();
  if (!cfg.available) return respond({ text: null, reason: "no_key" });

  const key = translit ? `translit|${to}|${text}` : `${from}|${to}|${text}`;
  const cached = cacheGet(key);
  if (cached !== undefined) return respond({ text: cached });

  if (!checkRateLimit(`translate:${getClientIp(request.headers)}`, Date.now())) {
    return respond({ text: null, reason: "rate_limited" });
  }

  try {
    const prompt = translit
      ? buildTransliteratePrompt(text, to)
      : buildTranslatePrompt(text, from, to);
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(cfg.model)}:generateContent`;
    const res = await fetch(url, {
      method: "POST",
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: { "x-goog-api-key": cfg.apiKey, "content-type": "application/json" },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: prompt.system }] },
        contents: [{ role: "user", parts: [{ text: prompt.user }] }],
        generationConfig: { temperature: 0.2 },
      }),
    });
    if (!res.ok) {
      // oxlint-disable-next-line no-console -- server-side diagnostic, status only
      console.warn(`[translate] Gemini request failed with status ${res.status}`);
      return respond({ text: null, reason: "error" });
    }
    const body = (await res.json()) as GeminiBody;
    const raw = (body.candidates?.[0]?.content?.parts ?? [])
      .filter((p) => !p.thought && typeof p.text === "string")
      .map((p) => p.text)
      .join("");
    const out = cleanTranslation(raw);
    if (!out) return respond({ text: null, reason: "error" });
    cacheSet(key, out);
    return respond({ text: out });
  } catch (err) {
    if (isTimeout(err)) return respond({ text: null, reason: "timeout" });
    // oxlint-disable-next-line no-console -- server-side diagnostic, never the key
    console.warn("[translate] Gemini fallback:", err instanceof Error ? err.name : "unknown error");
    return respond({ text: null, reason: "error" });
  }
}
