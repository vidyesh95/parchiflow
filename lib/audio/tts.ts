import type { LangCode } from "@/lib/clinical/types";
import type { TtsRequest } from "@/lib/contracts";
import { getTtsManifest, preloadTtsManifest, ttsAudioUrl, ttsAudioUrlSync } from "./tts-client";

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

/**
 * `discard` ends the guard without recording a window or starting the echo tail: used when
 * audio never actually began (autoplay blocked, 204, decode error) so a failed attempt does
 * not mute the mic for nothing before the browser-voice fallback takes over.
 */
function setSpeaking(v: boolean, discard = false): void {
  if (speaking === v) return;
  speaking = v;
  const t = now();
  if (v) {
    // Provisional start (guard raised); markPlayStart() refines it to real audio start.
    openStart = t;
  } else {
    if (!discard) {
      lastEndAt = t;
      if (openStart !== null) pushWindow(speakWindows, { start: openStart, end: t });
    }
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

/** Called when audio actually begins playing (audio `playing` event / utterance onstart). */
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
// Cloud voice (Gnani -> Gemini, decided server-side by GET /api/tts) plus prewarmed static
// mp3s from /audio/manifest.json, played through an HTMLAudioElement. Any failure -- 204 (no
// provider), HTTP error, decode error, autoplay block -- falls back silently to the browser
// voices below. Provider errors are never shown.
// ---------------------------------------------------------------------------

const CLOUD_TIMEOUT_MS = 6000;
const CLOUD_BACKOFF_MS = 8000;
const PRESTART_TIMEOUT_MS = 9000;
const MIN_AUDIO_BYTES = 256;

let cloudBackoffUntil = 0;
const prewarmed = new Set<string>();

/** Bumped by every speak()/cancelSpeech() so superseded async work stays silent. */
let gen = 0;
let fetchCtl: AbortController | null = null;

interface ActiveAudio {
  el: HTMLAudioElement;
  /** Settles the pending play promise; `played` is false only if audio never started. */
  stop: () => void;
}
let activeAudio: ActiveAudio | null = null;

if (typeof window !== "undefined") void preloadTtsManifest();

/**
 * Legacy switch. The cloud path is now always attempted (prewarmed files work with no key;
 * the server answers 204 when no provider is configured), so `false` is ignored.
 */
export function setCloudTtsEnabled(_on: boolean): void {}

const isApiUrl = (url: string) => url.startsWith("/api/tts");

/** Warm the HTTP cache for a prompt ahead of time. Never throws, never plays. */
export function prewarmSpeech(text: string, lang: LangCode): void {
  if (typeof window === "undefined" || !text.trim()) return;
  const url = ttsAudioUrlSync({ text, lang }, getTtsManifest());
  if (!isApiUrl(url) || prewarmed.has(url) || Date.now() < cloudBackoffUntil) return;
  prewarmed.add(url);
  void fetch(url)
    .then((r) => {
      if (r.status !== 200) prewarmed.delete(url);
      return r.arrayBuffer();
    })
    .catch(() => prewarmed.delete(url));
}

function stopAudio(): void {
  const a = activeAudio;
  if (!a) return;
  activeAudio = null;
  a.stop();
}

/**
 * Plays `el` (whose src is already set) synchronously from the caller's stack. Resolves
 * false only if audio never started (so the caller should fall back); true once it played,
 * was cancelled, or failed mid-way (never re-speak half-heard audio).
 * Speak window: guard raised now, refined to the real `playing` moment, closed on ended /
 * cancel (+ ECHO_TAIL_MS via the shared guard). A start that never happens is discarded.
 */
function playElement(el: HTMLAudioElement, cleanup?: () => void): Promise<boolean> {
  stopAudio();
  return new Promise<boolean>((resolve) => {
    let started = false;
    let settled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const finish = (result: boolean) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      el.removeEventListener("playing", onPlaying);
      el.removeEventListener("ended", onEnded);
      el.removeEventListener("error", onError);
      try {
        el.pause();
      } catch {
        /* ignore */
      }
      cleanup?.();
      if (activeAudio?.el === el) activeAudio = null;
      setSpeaking(false, !started);
      resolve(result);
    };
    const onPlaying = () => {
      if (started) return;
      started = true;
      markPlayStart();
      clearTimeout(timer);
      const d = Number.isFinite(el.duration) && el.duration > 0 ? el.duration * 1000 : 30_000;
      timer = setTimeout(() => finish(true), d + 1500);
    };
    const onEnded = () => finish(true);
    const onError = () => finish(started);

    el.addEventListener("playing", onPlaying);
    el.addEventListener("ended", onEnded);
    el.addEventListener("error", onError);
    timer = setTimeout(() => finish(started), PRESTART_TIMEOUT_MS);
    activeAudio = { el, stop: () => finish(true) };

    setSpeaking(true);
    try {
      const p = el.play();
      if (p && typeof p.catch === "function") p.catch(() => finish(started));
    } catch {
      finish(started);
    }
  });
}

/** GET the cloud audio; null on 204 / any error / non-audio body. Never throws. */
async function fetchAudioBlob(url: string, ctl: AbortController): Promise<Blob | null> {
  const timer = setTimeout(() => ctl.abort(), CLOUD_TIMEOUT_MS);
  try {
    const res = await fetch(url, { signal: ctl.signal });
    if (res.status !== 200) return null;
    const type = res.headers.get("content-type") ?? "";
    if (type && !type.startsWith("audio/")) return null;
    const blob = await res.blob();
    return blob.size >= MIN_AUDIO_BYTES ? blob : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export function cancelSpeech(): void {
  gen++;
  fetchCtl?.abort();
  fetchCtl = null;
  stopAudio();
  const s = synth();
  if (!s) return;
  try {
    s.cancel();
  } catch {
    /* ignore */
  }
  setSpeaking(false);
}

/** Browser speechSynthesis path. Window: guard now, refined at onstart, closed at onend/error. */
async function speakBrowser(text: string, lang: LangCode, my: number, rate?: number): Promise<void> {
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
      u.rate = rate ?? 0.95;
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

/** Workflow speech (non-gesture): prewarmed mp3 / Gnani / Gemini, else browser voice. */
export async function speak(text: string, lang: LangCode, opts?: { rate?: number }): Promise<void> {
  if (!text.trim()) return;
  const my = ++gen;
  fetchCtl?.abort();
  fetchCtl = null;
  stopAudio();

  if (typeof window !== "undefined" && typeof Audio !== "undefined") {
    const url = await ttsAudioUrl({ text, lang });
    if (my !== gen) return;
    if (!isApiUrl(url) || Date.now() >= cloudBackoffUntil) {
      const ctl = new AbortController();
      fetchCtl = ctl;
      const blob = await fetchAudioBlob(url, ctl);
      if (fetchCtl === ctl) fetchCtl = null;
      if (my !== gen) return; // superseded or cancelled while fetching
      if (blob) {
        const objectUrl = URL.createObjectURL(blob);
        const el = new Audio();
        el.src = objectUrl;
        const played = await playElement(el, () => URL.revokeObjectURL(objectUrl));
        if (played || my !== gen) return;
      }
      if (isApiUrl(url)) cloudBackoffUntil = Date.now() + CLOUD_BACKOFF_MS;
    }
  }

  await speakBrowser(text, lang, my, opts?.rate);
}

/**
 * Gesture-safe playback for tap handlers (Family Explainer "Listen"). Sets the audio src from
 * the already-loaded manifest and calls play() synchronously, which iOS Safari requires.
 * On any failure it silently falls back to the browser voice. Returns the element so the
 * caller can pause it or observe progress.
 */
export function playTtsInGesture(req: TtsRequest): HTMLAudioElement {
  const my = ++gen;
  fetchCtl?.abort();
  fetchCtl = null;
  stopAudio();
  const s = synth();
  if (s) {
    try {
      s.cancel();
    } catch {
      /* ignore */
    }
  }
  setSpeaking(false);

  const el = new Audio();
  el.preload = "auto";
  el.src = ttsAudioUrlSync(req, getTtsManifest());
  void playElement(el).then((played) => {
    if (!played && my === gen) return speakBrowser(req.text, req.lang, my);
  });
  return el;
}
