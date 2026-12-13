/**
 * Gnani Vachana TTS (Timbre v3.0) -- SERVER ONLY. The API key must never reach the browser.
 *
 * API facts (verified):
 *   POST https://api.vachana.ai/api/v1/tts/inference
 *   headers: Content-Type: application/json, X-API-Key-ID: <GNANI_API_KEY>
 *   body: { text, voice: "Shivani" (case-sensitive), model: "timbre-v3.0",
 *           language: hi-IN | mr-IN | en-IN | ta-IN | gu-IN | te-IN | kn-IN | ml-IN,
 *           audio_config: { container: "mp3", sample_rate: 24000, bitrate: "64k" } }
 *   200 = raw binary audio/mpeg (~37 KB / sentence, ~0.5 s). Max 2048 chars of text.
 *   Rate limit: 1 request/second per key AND only one active request at a time ->
 *   429 { detail: { error_code: "RATE_LIMITED" } }, no Retry-After. Others: 400/403/500/503 JSON.
 *
 * So calls are serialized in-process: one in flight, >= MIN_GAP_MS between request starts,
 * short FIFO queue (QUEUE_WAIT_MS) and then reject so the caller falls back to another voice.
 *
 * Self-contained (no `@/` imports) so scripts/prewarm-tts.ts can load it under plain node.
 */

if (typeof window !== "undefined") {
  throw new Error("lib/audio/gnani.ts is server-only");
}

const ENDPOINT = "https://api.vachana.ai/api/v1/tts/inference";
const DEFAULT_VOICE = "Shivani";
const DEFAULT_MODEL = "timbre-v3.0";
const MAX_CHARS = 2048;
const TIMEOUT_MS = 8000;
const MIN_GAP_MS = 1100; // limit is 1/s; small margin for clock/network jitter
const QUEUE_WAIT_MS = 2500;
const MAX_QUEUE = 3;

export type GnaniErrorKind =
  | "no_key"
  | "invalid"
  | "queue_full"
  | "queue_timeout"
  | "rate_limited"
  | "timeout"
  | "http"
  | "network"
  | "bad_audio";

export class GnaniError extends Error {
  kind: GnaniErrorKind;
  status?: number;
  constructor(kind: GnaniErrorKind, status?: number) {
    // Message is status-only: never provider text, never the key.
    super(status ? `gnani ${kind} (${status})` : `gnani ${kind}`);
    this.name = "GnaniError";
    this.kind = kind;
    this.status = status;
  }
}

export interface GnaniRequest {
  text: string;
  lang: string;
  voice?: string;
  /** Playback speed (0.8 | 1.0 | 1.2). Sent only when set and not 1. */
  speed?: number;
}

const PLACEHOLDER = /^your[-_]|^replace[-_]|placeholder|changeme|^<.+>$/i;

function readKey(): string | null {
  const key = (process.env.GNANI_API_KEY ?? "").trim();
  return key && !PLACEHOLDER.test(key) ? key : null;
}

export function gnaniAvailable(): boolean {
  return readKey() !== null;
}

/* ---- serialization: one in flight, spaced starts, short FIFO wait ---- */

interface Waiter {
  resolve: () => void;
  reject: (e: GnaniError) => void;
  timer: ReturnType<typeof setTimeout>;
}

let busy = false;
let lastStart = -Infinity;
let pumpTimer: ReturnType<typeof setTimeout> | null = null;
const waiters: Waiter[] = [];

function pump(): void {
  if (busy || pumpTimer || waiters.length === 0) return;
  const wait = lastStart + MIN_GAP_MS - Date.now();
  if (wait > 0) {
    pumpTimer = setTimeout(() => {
      pumpTimer = null;
      pump();
    }, wait);
    return;
  }
  const w = waiters.shift() as Waiter;
  clearTimeout(w.timer);
  busy = true;
  lastStart = Date.now();
  w.resolve();
}

function acquire(): Promise<void> {
  if (waiters.length >= MAX_QUEUE) return Promise.reject(new GnaniError("queue_full"));
  return new Promise<void>((resolve, reject) => {
    const w: Waiter = {
      resolve,
      reject,
      timer: setTimeout(() => {
        const i = waiters.indexOf(w);
        if (i >= 0) waiters.splice(i, 1);
        reject(new GnaniError("queue_timeout"));
      }, QUEUE_WAIT_MS),
    };
    waiters.push(w);
    pump();
  });
}

function release(): void {
  busy = false;
  pump();
}

/** Synthesize `text` -> mp3 (24 kHz, 64 kbps). Throws GnaniError; caller falls back silently. */
export async function gnaniSynthesize(req: GnaniRequest): Promise<ArrayBuffer> {
  const key = readKey();
  if (!key) throw new GnaniError("no_key");
  const text = req.text.trim();
  if (!text || text.length > MAX_CHARS) throw new GnaniError("invalid");

  const body = JSON.stringify({
    text,
    voice: req.voice || (process.env.GNANI_TTS_VOICE ?? "").trim() || DEFAULT_VOICE,
    model: (process.env.GNANI_TTS_MODEL ?? "").trim() || DEFAULT_MODEL,
    language: req.lang,
    ...(req.speed !== undefined && req.speed !== 1 ? { speed: req.speed } : {}),
    audio_config: { container: "mp3", sample_rate: 24000, bitrate: "64k" },
  });

  await acquire();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    let res: Response;
    try {
      res = await fetch(ENDPOINT, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-API-Key-ID": key },
        body,
        signal: controller.signal,
      });
    } catch (err) {
      const aborted =
        err instanceof Error && (err.name === "AbortError" || err.name === "TimeoutError");
      throw new GnaniError(aborted ? "timeout" : "network");
    }
    if (res.status === 429) throw new GnaniError("rate_limited", 429);
    if (!res.ok) throw new GnaniError("http", res.status);
    const type = res.headers.get("content-type") ?? "";
    if (type.includes("json")) throw new GnaniError("bad_audio", res.status);
    let audio: ArrayBuffer;
    try {
      audio = await res.arrayBuffer();
    } catch (err) {
      const aborted =
        err instanceof Error && (err.name === "AbortError" || err.name === "TimeoutError");
      throw new GnaniError(aborted ? "timeout" : "network");
    }
    if (audio.byteLength < 256) throw new GnaniError("bad_audio", res.status);
    return audio;
  } finally {
    clearTimeout(timer);
    release();
  }
}
