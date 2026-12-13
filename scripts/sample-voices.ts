/**
 * Generate 8 short voice auditions into /tmp/audition/ so the voice cast can be picked by ear.
 * Run: pnpm tts:sample   (node strips the TS types; no extra runner needed)
 *
 * Budget: 5 Gnani calls + 3 Gemini calls, no retries. Existing files are skipped (free re-runs).
 * Gnani: 1.2 s between calls. Gemini: 6 s between calls; a 429 stops all further Gemini calls.
 * Self-contained: the Gnani request carries `speed`, which lib/audio/gnani.ts does not expose.
 * Never prints or writes API keys or provider response bodies.
 */
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
for (const f of [".env.local", ".env"]) {
  try {
    process.loadEnvFile(resolve(root, f)); // never overrides vars already set; prints nothing
  } catch {
    /* file absent */
  }
}

const OUT = "/tmp/audition";
const GNANI_URL = "https://api.vachana.ai/api/v1/tts/inference";
const GEMINI_DEFAULT_MODEL = "gemini-3.8-flash-lite-tts";
const GNANI_GAP_MS = 1200;
const GEMINI_GAP_MS = 6000;
const TIMEOUT_MS = 20000;
const PLACEHOLDER = /^your[-_]|^replace[-_]|placeholder|changeme|^<.+>$/i;

type Clip =
  | {
      file: string;
      role: string;
      provider: "gnani";
      voice: string;
      lang: string;
      speed?: number;
      text: string;
    }
  | { file: string; role: string; provider: "gemini"; voice: string; style: string; text: string };

const CLIPS: Clip[] = [
  {
    file: "1-doctor-Rajeev.mp3",
    role: "doctor",
    provider: "gnani",
    voice: "Rajeev",
    lang: "en-IN",
    text: "Ramesh ji, aapko chaar din se bukhar hai. Main kuch tests likh raha hoon.",
  },
  {
    file: "2-doctor-Vinod.mp3",
    role: "doctor",
    provider: "gnani",
    voice: "Vinod",
    lang: "en-IN",
    text: "Ramesh ji, aapko chaar din se bukhar hai. Main kuch tests likh raha hoon.",
  },
  {
    file: "3-patient-male-Rakesh.mp3",
    role: "patient (male)",
    provider: "gnani",
    voice: "Rakesh",
    lang: "hi-IN",
    text: "Doctor sahab, chaar din se tez bukhar hai aur badan toot raha hai.",
  },
  {
    file: "4-mother-Sneha.mp3",
    role: "mother",
    provider: "gnani",
    voice: "Sneha",
    lang: "hi-IN",
    text: "Doctor sahab, isko do din se bukhar aur dast hai.",
  },
  {
    file: "5-elder-Mahendra.mp3",
    role: "elder (male)",
    provider: "gnani",
    voice: "Mahendra",
    lang: "hi-IN",
    speed: 0.8,
    text: "Doctor sahab, ghutno mein bahut dard rehta hai.",
  },
  {
    file: "6-assistant-Charon.wav",
    role: "assistant",
    provider: "gemini",
    voice: "Charon",
    style:
      "Speak in a calm, precise, warm British English accent, like a composed AI assistant helping a doctor. Measured pace, clear diction:",
    text: "Doctor, Ibuprofen may worsen bleeding in suspected dengue. Shall I drop it from the prescription?",
  },
  {
    file: "7-assistant-Fenrir.wav",
    role: "assistant",
    provider: "gemini",
    voice: "Fenrir",
    style:
      "Speak in a calm, precise, warm British English accent, like a composed AI assistant helping a doctor. Measured pace, clear diction:",
    text: "Doctor, Ibuprofen may worsen bleeding in suspected dengue. Shall I drop it from the prescription?",
  },
  {
    file: "8-child-Leda.wav",
    role: "child",
    provider: "gemini",
    voice: "Leda",
    style:
      "Speak like a shy six-year-old Indian girl talking to her doctor, small soft voice, in Hindi:",
    text: "Mumma, pet mein dard ho raha hai.",
  },
];

type Result = { ok: true } | { ok: false; status: string };

function readKey(name: string): string | null {
  const key = (process.env[name] ?? "").trim();
  return key && !PLACEHOLDER.test(key) ? key : null;
}

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** Wrap raw 16-bit mono PCM in a WAV container (same layout as app/api/tts/route.ts). */
function pcmToWav(pcm: Buffer, sampleRate: number): Buffer {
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
  return out;
}

let gnaniCalls = 0;
let geminiCalls = 0;
let lastGnani = -Infinity;
let lastGemini = -Infinity;
let geminiStopped = false;

async function runGnani(clip: Extract<Clip, { provider: "gnani" }>): Promise<Result> {
  const key = readKey("GNANI_API_KEY");
  if (!key) return { ok: false, status: "no key" };
  const wait = lastGnani + GNANI_GAP_MS - Date.now();
  if (wait > 0) await sleep(wait);
  lastGnani = Date.now();
  gnaniCalls++;
  const body = JSON.stringify({
    text: clip.text,
    voice: clip.voice,
    model: "timbre-v3.0",
    language: clip.lang,
    audio_config: { container: "mp3", sample_rate: 24000, bitrate: "64k" },
    ...(clip.speed === undefined ? {} : { speed: clip.speed }),
  });
  try {
    const res = await fetch(GNANI_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-API-Key-ID": key },
      body,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) return { ok: false, status: `HTTP ${res.status}` };
    if ((res.headers.get("content-type") ?? "").includes("json"))
      return { ok: false, status: `HTTP ${res.status} non-audio` };
    const audio = Buffer.from(await res.arrayBuffer());
    if (audio.byteLength < 256) return { ok: false, status: `HTTP ${res.status} short audio` };
    writeFileSync(resolve(OUT, clip.file), audio);
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      status: err instanceof Error && err.name === "TimeoutError" ? "timeout" : "network error",
    };
  }
}

async function runGemini(clip: Extract<Clip, { provider: "gemini" }>): Promise<Result> {
  const key = readKey("GEMINI_API_KEY");
  if (!key) return { ok: false, status: "no key" };
  const model = (process.env.GEMINI_TTS_MODEL ?? "").trim() || GEMINI_DEFAULT_MODEL;
  const wait = lastGemini + GEMINI_GAP_MS - Date.now();
  if (wait > 0) await sleep(wait);
  lastGemini = Date.now();
  geminiCalls++;
  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
      {
        method: "POST",
        headers: { "content-type": "application/json", "x-goog-api-key": key },
        body: JSON.stringify({
          contents: [{ parts: [{ text: `${clip.style} ${clip.text}` }] }],
          generationConfig: {
            responseModalities: ["AUDIO"],
            speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: clip.voice } } },
          },
        }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      },
    );
    if (res.status === 429) {
      geminiStopped = true;
      return { ok: false, status: "HTTP 429, Gemini stopped" };
    }
    if (!res.ok) return { ok: false, status: `HTTP ${res.status}` };
    const data = (await res.json()) as {
      candidates?: {
        content?: { parts?: { inlineData?: { mimeType?: string; data?: string } }[] };
      }[];
    };
    const inline = (data.candidates?.[0]?.content?.parts ?? []).find(
      (p) => typeof p.inlineData?.data === "string",
    )?.inlineData;
    if (!inline?.data) return { ok: false, status: "HTTP 200 no audio" };
    const rateMatch = /rate=(\d+)/i.exec(inline.mimeType ?? "");
    const rate = rateMatch ? Number(rateMatch[1]) : 24000;
    const sampleRate = rate >= 8000 && rate <= 48000 ? rate : 24000;
    writeFileSync(
      resolve(OUT, clip.file),
      pcmToWav(Buffer.from(inline.data, "base64"), sampleRate),
    );
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      status: err instanceof Error && err.name === "TimeoutError" ? "timeout" : "network error",
    };
  }
}

mkdirSync(OUT, { recursive: true });
const rows: string[] = [
  "# Voice audition clips (pnpm tts:sample)",
  "# file | role | provider/voice | OK/FAILED",
];

for (const clip of CLIPS) {
  const target =
    clip.provider === "gnani"
      ? `gnani/${clip.voice}${clip.speed ? ` speed=${clip.speed}` : ""}`
      : `gemini/${clip.voice}`;
  const path = resolve(OUT, clip.file);
  let status: string;
  if (existsSync(path)) {
    status = "OK (existing, not regenerated)";
  } else if (clip.provider === "gemini" && geminiStopped) {
    status = "FAILED (skipped, Gemini stopped after 429)";
  } else {
    const r = clip.provider === "gnani" ? await runGnani(clip) : await runGemini(clip);
    status = r.ok ? "OK" : `FAILED (${r.status})`;
  }
  rows.push(`${clip.file} | ${clip.role} | ${target} | ${status}`);
  console.log(`${clip.file}: ${status}`);
}

writeFileSync(resolve(OUT, "index.txt"), rows.join("\n") + "\n");
console.log(`index: ${resolve(OUT, "index.txt")}`);
console.log(`real API calls this run: Gnani ${gnaniCalls}, Gemini ${geminiCalls}`);
