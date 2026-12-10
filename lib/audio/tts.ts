import type { LangCode } from "@/lib/clinical/types";

/**
 * Speaker output keeps ringing in the room and Web Speech finals arrive
 * 0.5-1.5 s after the audio ends, so the guard outlives the speech.
 */
export const ECHO_TAIL_MS = 1200;
const MAX_WINDOWS = 12;

/** One stretch of TTS audio, in `performance.now()` milliseconds. */
export interface SpeakWindow {
  start: number;
  end: number;
}

/** Appends a window, keeping only the most recent `max` (ring buffer). */
export function pushWindow(list: SpeakWindow[], w: SpeakWindow, max = MAX_WINDOWS): void {
  list.push(w);
  if (list.length > max) list.splice(0, list.length - max);
}

/**
 * True when [startMs, endMs] (endMs defaults to startMs, i.e. a point) touches
 * any speak window extended by `tailMs`. `openStart` is a window still playing.
 */
export function windowsOverlap(
  list: readonly SpeakWindow[],
  openStart: number | null,
  startMs: number,
  endMs: number = startMs,
  tailMs: number = ECHO_TAIL_MS,
): boolean {
  if (openStart !== null && endMs >= openStart) return true;
  for (const w of list) {
    if (endMs >= w.start && startMs <= w.end + tailMs) return true;
  }
  return false;
}

let speaking = false;
let lastEndAt = -Infinity;
const speakWindows: SpeakWindow[] = [];
let openStart: number | null = null;
const listeners = new Set<(speaking: boolean) => void>();

function now(): number {
  return typeof performance !== "undefined" ? performance.now() : Date.now();
}

function setSpeaking(v: boolean): void {
  if (speaking === v) return;
  speaking = v;
  const t = now();
  if (v) {
    // Provisional start (guard raised); markPlayStart() refines it to real audio start.
    openStart = t;
  } else {
    lastEndAt = t;
    if (openStart !== null) pushWindow(speakWindows, { start: openStart, end: t });
    openStart = null;
  }
  listeners.forEach((cb) => {
    try {
      cb(v);
    } catch {
      /* ignore listener errors */
    }
  });
}

function synth(): SpeechSynthesis | null {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return null;
  return window.speechSynthesis;
}

/** Called when audio actually begins playing (Gemini source.start / utterance onstart). */
function markPlayStart(): void {
  if (openStart !== null) openStart = now();
}

/**
 * Did the doctor's utterance (started at `startMs`, optionally ending at
 * `endMs`; `performance.now()` clock) overlap TTS playback or its echo tail?
 */
export function overlapsSpeech(startMs: number, endMs?: number): boolean {
  return windowsOverlap(speakWindows, openStart, startMs, endMs ?? startMs, ECHO_TAIL_MS);
}

export function isSpeechGuardActive(at: number = now()): boolean {
  return speaking || at - lastEndAt < ECHO_TAIL_MS;
}

export function subscribeSpeaking(cb: (speaking: boolean) => void): () => void {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

function loadVoices(s: SpeechSynthesis): Promise<SpeechSynthesisVoice[]> {
  const existing = s.getVoices();
  if (existing.length > 0) return Promise.resolve(existing);
  return new Promise((resolve) => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      s.removeEventListener?.("voiceschanged", finish);
      clearTimeout(timer);
      resolve(s.getVoices());
    };
    const timer = setTimeout(finish, 1000);
    s.addEventListener?.("voiceschanged", finish);
  });
}

const norm = (l: string) => l.replace("_", "-").toLowerCase();

const NOVELTY_RE =
  /compact|albert|bad news|bells|boing|bubbles|cellos|jester|organ|trinoids|whisper|zarvox|superstar|wobble|good news|hysterical|deranged|pipe organ/i;

function scoreVoice(v: SpeechSynthesisVoice): number {
  let score = 0;
  if (/natural|neural|online/i.test(v.name)) score += 4;
  if (/google/i.test(v.name)) score += 3;
  if (/premium|enhanced|siri/i.test(v.name)) score += 2;
  if (v.localService === false) score += 1;
  if (NOVELTY_RE.test(v.name)) score -= 5;
  return score;
}

/** Highest score wins; ties keep the browser's own order (first wins). */
function best(candidates: SpeechSynthesisVoice[]): SpeechSynthesisVoice | null {
  let top: SpeechSynthesisVoice | null = null;
  let topScore = -Infinity;
  for (const v of candidates) {
    const sc = scoreVoice(v);
    if (sc > topScore) {
      top = v;
      topScore = sc;
    }
  }
  return top;
}

export function pickVoice(
  voices: SpeechSynthesisVoice[],
  lang: LangCode,
): SpeechSynthesisVoice | null {
  const want = norm(lang);
  const prefix = want.split("-")[0];
  const tiers: ((v: SpeechSynthesisVoice) => boolean)[] = [
    (v) => norm(v.lang) === want,
    (v) => norm(v.lang).split("-")[0] === prefix,
    (v) => norm(v.lang) === "en-in",
    (v) => norm(v.lang).startsWith("en"),
  ];
  for (const match of tiers) {
    const hit = best(voices.filter(match));
    if (hit) return hit;
  }
  return null;
}

// ---------------------------------------------------------------------------
// Optional Gemini TTS (only enabled when /api/health reports the gemini engine).
// Any failure falls back to the browser voices below.
// ---------------------------------------------------------------------------

const CLOUD_TIMEOUT_MS = 4500;
const CLOUD_BACKOFF_MS = 20_000;
const CACHE_MAX = 30;

let cloudEnabled = false;
let cloudBackoffUntil = 0;
let audioCtx: AudioContext | null = null;
const bufferCache = new Map<string, AudioBuffer>();
const inflight = new Map<string, Promise<AudioBuffer | null>>();

/** Bumped by every speak()/cancelSpeech() so superseded async work stays silent. */
let gen = 0;
let fetchCtl: AbortController | null = null;
let activeSrc: AudioBufferSourceNode | null = null;
let activeDone: (() => void) | null = null;

export function setCloudTtsEnabled(on: boolean): void {
  cloudEnabled = on;
}

function getAudioCtx(): AudioContext | null {
  if (audioCtx) return audioCtx;
  if (typeof window === "undefined") return null;
  const Ctor =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  try {
    audioCtx = new Ctor();
  } catch {
    audioCtx = null;
  }
  return audioCtx;
}

/**
 * 16-bit little-endian mono PCM (base64) to an AudioBuffer. Gemini may return
 * either raw L16 or a WAV (RIFF) container; for WAV we read the sample rate
 * from the fmt chunk and skip to the data chunk so the header isn't played.
 */
function decodePcm(base64: string, sampleRate: number): AudioBuffer | null {
  const ctx = getAudioCtx();
  if (!ctx) return null;
  const bin = atob(base64);
  const all = new Uint8Array(bin.length);
  for (let i = 0; i < all.length; i++) all[i] = bin.charCodeAt(i);
  const view = new DataView(all.buffer);
  let offset = 0;
  let end = all.length;
  let rate = sampleRate;
  if (all.length > 44 && bin.startsWith("RIFF") && bin.slice(8, 12) === "WAVE") {
    let p = 12;
    while (p + 8 <= all.length) {
      const id = bin.slice(p, p + 4);
      const size = view.getUint32(p + 4, true);
      if (id === "fmt ") rate = view.getUint32(p + 12, true) || rate;
      if (id === "data") {
        offset = p + 8;
        end = Math.min(all.length, offset + size);
        break;
      }
      p += 8 + size + (size % 2);
    }
  }
  const frames = Math.floor((end - offset) / 2);
  if (frames <= 0) return null;
  const buf = ctx.createBuffer(1, frames, rate);
  const ch = buf.getChannelData(0);
  for (let i = 0; i < frames; i++) ch[i] = view.getInt16(offset + i * 2, true) / 32768;
  return buf;
}

async function requestCloudBuffer(
  text: string,
  lang: LangCode,
  ctl: AbortController,
): Promise<AudioBuffer | null> {
  const timer = setTimeout(() => ctl.abort(), CLOUD_TIMEOUT_MS);
  try {
    const res = await fetch("/api/tts", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ text, lang }),
      signal: ctl.signal,
    });
    if (!res.ok) return null;
    const j = (await res.json()) as {
      source?: string;
      pcmBase64?: unknown;
      sampleRate?: unknown;
    };
    if (j.source !== "gemini" || typeof j.pcmBase64 !== "string") return null;
    const rate = Number(j.sampleRate);
    return decodePcm(j.pcmBase64, rate >= 8000 && rate <= 48000 ? rate : 24000);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function getCloudBuffer(
  text: string,
  lang: LangCode,
  ctl: AbortController,
): Promise<AudioBuffer | null> {
  const key = `${lang}|${text}`;
  const cached = bufferCache.get(key);
  if (cached) return Promise.resolve(cached);
  const pending = inflight.get(key);
  if (pending) return pending;
  const p = requestCloudBuffer(text, lang, ctl)
    .then((buf) => {
      if (buf) {
        bufferCache.set(key, buf);
        if (bufferCache.size > CACHE_MAX) {
          const oldest = bufferCache.keys().next().value;
          if (oldest !== undefined) bufferCache.delete(oldest);
        }
      } else {
        cloudBackoffUntil = Date.now() + CLOUD_BACKOFF_MS;
      }
      return buf;
    })
    .finally(() => inflight.delete(key));
  inflight.set(key, p);
  return p;
}

/** Fetch and cache a prompt ahead of time. Never throws, never plays. */
export function prewarmSpeech(text: string, lang: LangCode): void {
  if (!cloudEnabled || !text.trim() || Date.now() < cloudBackoffUntil) return;
  void getCloudBuffer(text, lang, new AbortController()).catch(() => {});
}

function stopBuffer(): void {
  const src = activeSrc;
  if (!src) return;
  const done = activeDone;
  activeSrc = null;
  activeDone = null;
  if (done) src.removeEventListener("ended", done);
  try {
    src.stop();
  } catch {
    /* already stopped */
  }
  try {
    src.disconnect();
  } catch {
    /* ignore */
  }
  setSpeaking(false);
  done?.();
}

async function playBuffer(buf: AudioBuffer): Promise<boolean> {
  const ctx = getAudioCtx();
  if (!ctx) return false;
  try {
    if (ctx.state === "suspended") await ctx.resume();
  } catch {
    return false;
  }
  if (ctx.state !== "running") return false;
  stopBuffer();
  await new Promise<void>((resolve) => {
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.connect(ctx.destination);
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (activeSrc === src) {
        activeSrc = null;
        activeDone = null;
        setSpeaking(false);
      }
      resolve();
    };
    const timer = setTimeout(finish, buf.duration * 1000 + 1500);
    src.addEventListener("ended", finish);
    activeSrc = src;
    activeDone = finish;
    setSpeaking(true);
    try {
      src.start();
      markPlayStart();
    } catch {
      finish();
    }
  });
  return true;
}

export function cancelSpeech(): void {
  gen++;
  fetchCtl?.abort();
  fetchCtl = null;
  stopBuffer();
  const s = synth();
  if (!s) return;
  try {
    s.cancel();
  } catch {
    /* ignore */
  }
  setSpeaking(false);
}

export async function speak(text: string, lang: LangCode, opts?: { rate?: number }): Promise<void> {
  if (!text.trim()) return;
  const my = ++gen;
  fetchCtl?.abort();
  fetchCtl = null;
  stopBuffer();

  if (cloudEnabled && Date.now() >= cloudBackoffUntil) {
    const ctl = new AbortController();
    fetchCtl = ctl;
    const buf = await getCloudBuffer(text, lang, ctl);
    if (fetchCtl === ctl) fetchCtl = null;
    if (my !== gen) return; // superseded or cancelled while fetching
    if (buf) {
      try {
        if (await playBuffer(buf)) return;
      } catch {
        setSpeaking(false);
      }
      if (my !== gen) return;
    }
  }

  const s = synth();
  if (!s || typeof SpeechSynthesisUtterance === "undefined") return;
  try {
    const voices = await loadVoices(s);
    if (my !== gen) return;
    try {
      s.cancel();
    } catch {
      /* ignore */
    }
    await new Promise<void>((resolve) => {
      let settled = false;
      const timer = setTimeout(() => finish(), text.length * 90 + 2000);
      const finish = () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        setSpeaking(false);
        resolve();
      };
      const u = new SpeechSynthesisUtterance(text);
      u.lang = lang;
      u.rate = opts?.rate ?? 0.95;
      const voice = pickVoice(voices, lang);
      if (voice) {
        u.voice = voice;
        u.lang = voice.lang;
      }
      u.onstart = () => {
        setSpeaking(true);
        markPlayStart();
      };
      u.onend = finish;
      u.onerror = finish;
      // Guard immediately: onstart may lag behind speak().
      setSpeaking(true);
      try {
        s.speak(u);
      } catch {
        finish();
      }
    });
  } catch {
    setSpeaking(false);
  }
}
