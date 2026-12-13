import { z } from "zod";
import { gnaniAvailable, gnaniSynthesize } from "@/lib/audio/gnani";
import { DEFAULT_TTS_VOICE, normalizeTtsText, ttsCacheKey } from "@/lib/audio/tts-key";
import { LangCodeSchema } from "@/lib/clinical/schemas";
import type { VoiceRole } from "@/lib/contracts";
import { VOICE_CAST, castVoiceFor } from "@/data/voices";
import { getGeminiConfig, getGeminiTtsConfig, ttsModelFollowsStyle } from "@/lib/env";
import { checkRateLimit, getClientIp } from "@/lib/llm/rate-limit";

const TIMEOUT_MS = 8000; // client gives up at 2.5 s; the server keeps going so the LRU is warm for the repeat
const DEFAULT_SAMPLE_RATE = 24000;

const GET_MAX_CHARS = 600; // URL-safety cap
const LRU_MAX = 64;
const GEMINI_CACHE_TTL_MS = 60_000; // a Gemini voice must not outlive a Gnani recovery for long

const CACHE_IMMUTABLE = "public, max-age=86400, s-maxage=86400, immutable";
const CACHE_NONE = "no-store";

const TtsRequestSchema = z.object({
  text: z.string().min(1).max(400),
  lang: LangCodeSchema,
});

const VoiceSchema = z.string().regex(/^[A-Za-z0-9_-]{1,32}$/);
const RoleSchema = z.enum(Object.keys(VOICE_CAST) as [VoiceRole, ...VoiceRole[]]);

type LocalReason = "no_key" | "rate_limited" | "timeout" | "error" | "invalid";

type TtsResponse =
  | { source: "local"; reason: LocalReason }
  | { source: "gemini"; pcmBase64: string; sampleRate: number; latencyMs: number };

function respond(body: TtsResponse): Response {
  // Always 200: the browser voice is the fallback, so the demo never looks broken.
  return Response.json(body, { status: 200, headers: { "cache-control": CACHE_NONE } });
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

/* ------------------------------ providers ------------------------------ */

type GeminiResult =
  | { ok: true; pcmBase64: string; sampleRate: number; latencyMs: number }
  | { ok: false; reason: LocalReason };

async function geminiSynthesize(
  text: string,
  ip: string,
  override?: { voice?: string; style?: string },
): Promise<GeminiResult> {
  const cfg = getGeminiConfig();
  if (!cfg.available) return { ok: false, reason: "no_key" };

  // Separate per-IP bucket from /api/analyze so spoken prompts can't starve analysis.
  if (!checkRateLimit(`tts:${ip}`, Date.now())) return { ok: false, reason: "rate_limited" };

  const { model, voice: defaultVoice } = getGeminiTtsConfig();
  const voice = override?.voice || defaultVoice;
  // Style instructions go before the text, but only for models that follow them: others would
  // read "Speak in a calm, precise..." out loud. Without it the cast voice still speaks plain text.
  const prompt =
    override?.style && ttsModelFollowsStyle(model) ? `${override.style} ${text}` : text;
  const started = Date.now();
  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
      {
        method: "POST",
        headers: { "content-type": "application/json", "x-goog-api-key": cfg.apiKey },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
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
      return { ok: false, reason: "error" };
    }

    const data = (await res.json()) as {
      candidates?: { content?: { parts?: GeminiPart[] } }[];
    };
    const parts = data.candidates?.[0]?.content?.parts ?? [];
    const audio = parts.find((p) => typeof p.inlineData?.data === "string" && p.inlineData.data);
    if (!audio?.inlineData?.data) return { ok: false, reason: "invalid" };

    return {
      ok: true,
      pcmBase64: audio.inlineData.data,
      sampleRate: parseRate(audio.inlineData.mimeType),
      latencyMs: Date.now() - started,
    };
  } catch (err) {
    if (isTimeout(err)) return { ok: false, reason: "timeout" };
    if (err instanceof SyntaxError) return { ok: false, reason: "invalid" };
    return { ok: false, reason: "error" };
  }
}

/** Wrap raw 16-bit mono PCM in a WAV container so an <audio> element can play it. */
function pcmToWav(pcmBase64: string, sampleRate: number): ArrayBuffer {
  const pcm = Buffer.from(pcmBase64, "base64");
  const out = Buffer.alloc(44 + pcm.length);
  out.write("RIFF", 0, "ascii");
  out.writeUInt32LE(36 + pcm.length, 4);
  out.write("WAVEfmt ", 8, "ascii");
  out.writeUInt32LE(16, 16);
  out.writeUInt16LE(1, 20); // PCM
  out.writeUInt16LE(1, 22); // mono
  out.writeUInt32LE(sampleRate, 24);
  out.writeUInt32LE(sampleRate * 2, 28);
  out.writeUInt16LE(2, 32);
  out.writeUInt16LE(16, 34);
  out.write("data", 36, "ascii");
  out.writeUInt32LE(pcm.length, 40);
  pcm.copy(out, 44);
  return out.buffer.slice(out.byteOffset, out.byteOffset + out.byteLength);
}

/* ------------------------- shared synthesize() ------------------------- */

type Chain = "gnani+gemini" | "gemini";

type SynthResult =
  | { provider: "gnani"; audio: ArrayBuffer; contentType: "audio/mpeg"; primary: boolean }
  | { provider: "gemini"; gemini: Extract<GeminiResult, { ok: true }>; primary: boolean }
  | { provider: "none"; reason: LocalReason };

interface SynthReq {
  text: string;
  lang: string;
  voice: string;
  role?: VoiceRole;
}

/** Who speaks first, with which voice; the other provider is the (non-cacheable) fallback. */
interface Plan {
  primary: "gnani" | "gemini";
  gnani: { voice: string; speed?: number };
  gemini: { voice?: string; style?: string };
}

function planFor(req: SynthReq): Plan {
  if (!req.role) return { primary: "gnani", gnani: { voice: req.voice }, gemini: {} };
  const cast = VOICE_CAST[req.role];
  if (cast.provider === "gnani") {
    // Fallback Gemini uses the env/default voice with no style (the role's style is for its own voice).
    return {
      primary: "gnani",
      gnani: { voice: castVoiceFor(req.role, req.lang), speed: cast.speed },
      gemini: {},
    };
  }
  return {
    primary: "gemini",
    gnani: { voice: DEFAULT_TTS_VOICE },
    gemini: { voice: cast.voice, style: cast.style },
  };
}

/**
 * Provider chain: primary provider -> the other provider -> none. POST keeps its Gemini-only
 * JSON contract. Provider errors are swallowed here (status-only server log), never sent on.
 */
async function synthesize(req: SynthReq, ip: string, chain: Chain): Promise<SynthResult> {
  const plan =
    chain === "gemini"
      ? { ...planFor({ ...req, role: undefined }), primary: "gemini" as const }
      : planFor(req);
  // A role has one cast voice. Another provider's default voice would be the wrong person (an
  // Indian female voice for the assistant, a female Gemini voice for the doctor), so a role
  // request never crosses providers: on failure it returns 204 and the client uses the role's
  // browser voice (en-GB male for the assistant, pitched-up Hindi for a child).
  const order: ("gnani" | "gemini")[] =
    chain === "gemini"
      ? ["gemini"]
      : req.role
        ? [plan.primary]
        : plan.primary === "gnani"
          ? ["gnani", "gemini"]
          : ["gemini", "gnani"];
  let lastReason: LocalReason = "no_key";
  for (const provider of order) {
    const primary = provider === plan.primary;
    if (provider === "gnani") {
      if (!gnaniAvailable()) continue;
      try {
        const audio = await gnaniSynthesize({
          text: req.text,
          lang: req.lang,
          voice: plan.gnani.voice,
          ...(plan.gnani.speed !== undefined ? { speed: plan.gnani.speed } : {}),
        });
        return { provider: "gnani", audio, contentType: "audio/mpeg", primary };
      } catch (err) {
        const kind =
          err instanceof Error && "kind" in err ? String((err as { kind: unknown }).kind) : "error";
        // oxlint-disable-next-line no-console -- server-side diagnostic, kind only
        console.warn(`[tts] Gnani fallback: ${kind}`);
        lastReason = "error";
      }
    } else {
      const g = await geminiSynthesize(req.text, ip, plan.gemini);
      if (g.ok) return { provider: "gemini", gemini: g, primary };
      lastReason = g.reason;
    }
  }
  return { provider: "none", reason: lastReason };
}

/* --------------------------- LRU + single-flight --------------------------- */

interface CacheEntry {
  provider: "gnani" | "gemini";
  audio: ArrayBuffer;
  contentType: string;
  /** Came from the primary provider for this request, so it may be cached publicly. */
  primary: boolean;
  expires: number; // Infinity for a primary-provider result
}

const lru = new Map<string, CacheEntry>();
const inflight = new Map<string, Promise<CacheEntry | null>>();

function lruGet(key: string, now: number): CacheEntry | null {
  const hit = lru.get(key);
  if (!hit) return null;
  if (hit.expires <= now) {
    lru.delete(key);
    return null;
  }
  lru.delete(key); // refresh recency
  lru.set(key, hit);
  return hit;
}

function lruSet(key: string, entry: CacheEntry): void {
  lru.delete(key);
  lru.set(key, entry);
  while (lru.size > LRU_MAX) {
    const oldest = lru.keys().next().value;
    if (oldest === undefined) break;
    lru.delete(oldest);
  }
}

async function resolveGet(key: string, req: SynthReq, ip: string): Promise<CacheEntry | null> {
  const hit = lruGet(key, Date.now());
  if (hit) return hit;

  // Several phones tapping the same line at once share one provider call.
  const pending = inflight.get(key);
  if (pending) return pending;

  const p = (async (): Promise<CacheEntry | null> => {
    const r = await synthesize(req, ip, "gnani+gemini");
    if (r.provider === "none") return null;
    const entry: CacheEntry =
      r.provider === "gnani"
        ? {
            provider: "gnani",
            audio: r.audio,
            contentType: r.contentType,
            primary: r.primary,
            expires: r.primary ? Infinity : Date.now() + GEMINI_CACHE_TTL_MS,
          }
        : {
            provider: "gemini",
            audio: pcmToWav(r.gemini.pcmBase64, r.gemini.sampleRate),
            contentType: "audio/wav",
            primary: r.primary,
            // A fallback Gemini voice must not outlive a primary recovery for long.
            expires: r.primary ? Infinity : Date.now() + GEMINI_CACHE_TTL_MS,
          };
    lruSet(key, entry);
    return entry;
  })().finally(() => inflight.delete(key));
  inflight.set(key, p);
  return p;
}

/* -------------------------------- handlers -------------------------------- */

function noContent(): Response {
  // Client falls back to browser speechSynthesis. Never cache a failure.
  return new Response(null, { status: 204, headers: { "cache-control": CACHE_NONE } });
}

function badRequest(): Response {
  return new Response(null, { status: 400, headers: { "cache-control": CACHE_NONE } });
}

export async function GET(request: Request): Promise<Response> {
  const params = new URL(request.url).searchParams;
  const rawText = params.get("t") ?? "";
  const lang = LangCodeSchema.safeParse(params.get("l"));
  const rawVoice = params.get("v");
  const voice =
    rawVoice === null || rawVoice === "" ? DEFAULT_TTS_VOICE : VoiceSchema.safeParse(rawVoice).data;
  const rawRole = params.get("r");
  const role =
    rawRole === null || rawRole === ""
      ? { success: true as const, data: undefined }
      : RoleSchema.safeParse(rawRole);

  if (!lang.success || voice === undefined || !role.success) return badRequest();
  const text = normalizeTtsText(rawText);
  if (text.length < 1 || text.length > GET_MAX_CHARS) return badRequest();

  const req: SynthReq = { text, lang: lang.data, voice, role: role.data };
  // Key on the ORIGINAL text: a Gemini style prefix is applied server-side and never hashed.
  const entry = await resolveGet(
    ttsCacheKey({ text, lang: lang.data, voice, role: role.data }),
    req,
    getClientIp(request.headers),
  );
  if (!entry) return noContent();

  return new Response(entry.audio, {
    status: 200,
    headers: {
      "content-type": entry.contentType,
      "x-tts-provider": entry.provider,
      // Only the primary voice may be cached by the browser/CDN; a fallback voice must not stick.
      "cache-control": entry.primary ? CACHE_IMMUTABLE : CACHE_NONE,
    },
  });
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

  const r = await synthesize(
    { text: parsed.data.text, lang: parsed.data.lang, voice: DEFAULT_TTS_VOICE },
    getClientIp(request.headers),
    "gemini",
  );
  if (r.provider === "gemini") {
    const { pcmBase64, sampleRate, latencyMs } = r.gemini;
    return respond({ source: "gemini", pcmBase64, sampleRate, latencyMs });
  }
  return respond({ source: "local", reason: r.provider === "none" ? r.reason : "error" });
}
