/**
 * Provider calls for the offline TTS scripts (plain `node --experimental-strip-types`).
 * Status-only errors: never returns or logs response bodies, keys, or request text.
 */
import { spawnSync } from "node:child_process";

const GNANI_URL = "https://api.vachana.ai/api/v1/tts/inference";
export const GEMINI_DEFAULT_TTS_MODEL = "gemini-2.5-flash-preview-tts";

/** Mirror of lib/env.ts ttsModelFollowsStyle (plain-node scripts can't import it). */
export function geminiModelFollowsStyle(model: string = currentGeminiModel()): boolean {
  return /gemini-2\.5-flash|gemini-3\.1-flash/.test(model);
}

export function currentGeminiModel(): string {
  return (process.env.GEMINI_TTS_MODEL ?? "").trim() || GEMINI_DEFAULT_TTS_MODEL;
}

/**
 * A spoken line lasts roughly 0.06-0.08 s per character. Far longer means the model read the
 * style instruction (or something else) aloud, so the clip must not be saved.
 */
export function pcmTooLong(pcm: Buffer, sampleRate: number, text: string): boolean {
  const seconds = pcm.length / (sampleRate * 2);
  return seconds > 2 + text.length * 0.11;
}
const PLACEHOLDER = /^your[-_]|^replace[-_]|placeholder|changeme|^<.+>$/i;

export type CallResult =
  | { ok: true; audio: Buffer }
  | { ok: false; status: string; rateLimited?: boolean };

export function readKey(name: string): string | null {
  const key = (process.env[name] ?? "").trim();
  return key && !PLACEHOLDER.test(key) ? key : null;
}

const failure = (err: unknown): CallResult => ({
  ok: false,
  status: err instanceof Error && err.name === "TimeoutError" ? "timeout" : "network error",
});

/** Gnani Vachana TTS -> MP3 bytes. `speed` is sent only when set and not 1. */
export async function gnaniCall(
  req: { text: string; lang: string; voice: string; speed?: number },
  timeoutMs = 20_000,
): Promise<CallResult> {
  const key = readKey("GNANI_API_KEY");
  if (!key) return { ok: false, status: "no key" };
  try {
    const res = await fetch(GNANI_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-API-Key-ID": key },
      body: JSON.stringify({
        text: req.text,
        voice: req.voice,
        model: "timbre-v3.0",
        language: req.lang,
        audio_config: { container: "mp3", sample_rate: 24000, bitrate: "64k" },
        ...(req.speed && req.speed !== 1 ? { speed: req.speed } : {}),
      }),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok)
      return { ok: false, status: `HTTP ${res.status}`, rateLimited: res.status === 429 };
    if ((res.headers.get("content-type") ?? "").includes("json"))
      return { ok: false, status: `HTTP ${res.status} non-audio` };
    const audio = Buffer.from(await res.arrayBuffer());
    if (audio.byteLength < 256) return { ok: false, status: `HTTP ${res.status} short audio` };
    return { ok: true, audio };
  } catch (err) {
    return failure(err);
  }
}

/** Gemini TTS -> raw 16-bit mono PCM (`audio`) plus its sample rate. */
export async function geminiPcmCall(
  req: { prompt: string; voice: string },
  timeoutMs = 60_000,
): Promise<CallResult & { sampleRate?: number }> {
  const key = readKey("GEMINI_API_KEY");
  if (!key) return { ok: false, status: "no key" };
  const model = (process.env.GEMINI_TTS_MODEL ?? "").trim() || GEMINI_DEFAULT_TTS_MODEL;
  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
      {
        method: "POST",
        headers: { "content-type": "application/json", "x-goog-api-key": key },
        body: JSON.stringify({
          contents: [{ parts: [{ text: req.prompt }] }],
          generationConfig: {
            responseModalities: ["AUDIO"],
            speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: req.voice } } },
          },
        }),
        signal: AbortSignal.timeout(timeoutMs),
      },
    );
    if (!res.ok)
      return { ok: false, status: `HTTP ${res.status}`, rateLimited: res.status === 429 };
    const data = (await res.json()) as {
      candidates?: {
        content?: { parts?: { inlineData?: { mimeType?: string; data?: string } }[] };
      }[];
    };
    const inline = (data.candidates?.[0]?.content?.parts ?? []).find(
      (p) => typeof p.inlineData?.data === "string",
    )?.inlineData;
    if (!inline?.data) return { ok: false, status: "HTTP 200 no audio" };
    const m = /rate=(\d+)/i.exec(inline.mimeType ?? "");
    const rate = m ? Number(m[1]) : 24000;
    return {
      ok: true,
      audio: Buffer.from(inline.data, "base64"),
      sampleRate: rate >= 8000 && rate <= 48000 ? rate : 24000,
    };
  } catch (err) {
    return failure(err);
  }
}

export function ffmpegAvailable(): boolean {
  return spawnSync("ffmpeg", ["-version"], { stdio: "ignore" }).status === 0;
}

/** Raw s16le mono PCM -> 24 kHz mono ~64 kbps MP3 (real MP3 so Safari plays it). */
export function pcmToMp3(pcm: Buffer, sampleRate: number): Buffer | null {
  const r = spawnSync(
    "ffmpeg",
    [
      "-v",
      "error",
      "-f",
      "s16le",
      "-ar",
      String(sampleRate),
      "-ac",
      "1",
      "-i",
      "pipe:0",
      "-ar",
      "24000",
      "-ac",
      "1",
      "-b:a",
      "64k",
      "-f",
      "mp3",
      "pipe:1",
    ],
    { input: pcm, maxBuffer: 32 * 1024 * 1024 },
  );
  return r.status === 0 && r.stdout.length > 256 ? r.stdout : null;
}
