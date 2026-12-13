/* oxlint-disable unicorn/prefer-add-event-listener -- utterance/audio handlers rely on el.onX = fn replacing the previous handler; addEventListener could stack duplicates */
import type { LangCode } from "@/lib/clinical/types";
import type { SpeechEvent, TtsRequest, VoiceRole } from "@/lib/contracts";
import { VOICE_CAST } from "@/data/voices";
import { getTtsManifest, preloadTtsManifest, ttsAudioUrl, ttsAudioUrlSync } from "./tts-client";
import { normalizeTtsText } from "./tts-key";

/**
 * Speaker output keeps ringing in the room. The tail is short (400 ms) on purpose: whether a
 * final inside it is echo is decided by token overlap with the spoken text (isEchoOf), so a
 * doctor's quick answer right after a prompt is kept.
 */
export const ECHO_TAIL_MS = 400;
const MAX_WINDOWS = 12;

/** One stretch of TTS audio, in `performance.now()` milliseconds. */
export interface SpeakWindow {
  start: number;
  end: number;
  /** Everything spoken inside the window (used by the token-overlap echo rule). */
  text?: string;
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

/** Normalized word tokens (letters/marks/digits, any script), lowercased. */
export function echoTokens(t: string): string[] {
  return (
    t
      .normalize("NFC")
      .toLowerCase()
      .match(/[\p{L}\p{M}\p{N}]+/gu) ?? []
  );
}

/**
 * Is `utterance` a re-recognition of `spokenText` (our own TTS picked up by the mic)?
 * Needs >= 3 shared tokens AND shared/utterance-tokens >= 0.6, so a short real answer
 * ("Azithromycin", "haan hata do") after a prompt that mentions it is never echo.
 */
export function isEchoOf(utterance: string, spokenText: string): boolean {
  const u = echoTokens(utterance);
  if (u.length === 0) return false;
  const spoken = new Set(echoTokens(spokenText));
  let shared = 0;
  for (const tok of u) if (spoken.has(tok)) shared++;
  return shared >= 3 && shared / u.length >= 0.6;
}

let speaking = false;
let lastEndAt = -Infinity;
const speakWindows: SpeakWindow[] = [];
let openStart: number | null = null;
let openText = "";
/** Real audio (or a fallback utterance) began inside the open window. */
let windowAudible = false;
/** Audio is playing right now (not merely queued / fetching). */
let audioActive = false;
const listeners = new Set<(speaking: boolean) => void>();
const speechListeners = new Set<(e: SpeechEvent) => void>();

function now(): number {
  return typeof performance !== "undefined" ? performance.now() : Date.now();
}

/**
 * `discard` ends the guard without recording a window or starting the echo tail: used when
 * audio never actually began (nothing playable, cancelled while fetching) so a failed attempt
 * does not mute the mic for nothing.
 */
function setSpeaking(v: boolean, discard = false): void {
  if (speaking === v) return;
  speaking = v;
  const t = now();
  if (v) {
    // Window opens at ENQUEUE, so the guard is up before the audio is fetched.
    openStart = t;
    openText = "";
    windowAudible = false;
  } else {
    if (!discard) {
      lastEndAt = t;
      if (openStart !== null)
        pushWindow(speakWindows, { start: openStart, end: t, text: openText });
    }
    openStart = null;
    openText = "";
    windowAudible = false;
  }
  listeners.forEach((cb) => {
    try {
      cb(v);
    } catch {
      /* ignore listener errors */
    }
  });
}

function emitSpeech(e: SpeechEvent): void {
  speechListeners.forEach((cb) => {
    try {
      cb(e);
    } catch {
      /* ignore listener errors */
    }
  });
}

function synth(): SpeechSynthesis | null {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return null;
  return window.speechSynthesis;
}

/**
 * Did the doctor's utterance (started at `startMs`, optionally ending at
 * `endMs`; `performance.now()` clock) overlap TTS playback or its echo tail?
 */
export function overlapsSpeech(startMs: number, endMs?: number): boolean {
  return windowsOverlap(speakWindows, openStart, startMs, endMs ?? startMs, ECHO_TAIL_MS);
}

/**
 * Should a FINAL transcript be dropped as TTS echo? (a) its start falls in a speak window + tail
 * AND (b)/(c) it re-recognizes the text spoken in those windows (see isEchoOf).
 */
export function isEchoUtterance(text: string, startMs: number, endMs?: number): boolean {
  const spoken = spokenAround(startMs, endMs);
  return spoken.length > 0 && isEchoOf(text, spoken.join(" "));
}

/** Texts of the speak windows (+ tail) that [startMs, endMs] touches. */
function spokenAround(startMs: number, endMs?: number): string[] {
  const end = endMs ?? startMs;
  const spoken: string[] = [];
  if (openStart !== null && end >= openStart && openText) spoken.push(openText);
  for (const w of speakWindows) {
    if (end >= w.start && startMs <= w.end + ECHO_TAIL_MS && w.text) spoken.push(w.text);
  }
  return spoken;
}

/**
 * Chrome often returns our own prompt and the doctor's reply as ONE final: "listening doctor new
 * patient", "prescription ready for your review doctor done parchi". If the utterance BEGINS with
 * an in-order re-recognition of the END of a spoken text (>= 2 words, >= 60% of it), returns the
 * doctor's remainder; otherwise null. A reply that repeats part of a question ("Dolo 650 TDS for 5
 * days" after "Did you mean Dolo 650?") is never cut.
 */
export function stripEchoPrefixOf(utterance: string, spokenText: string): string | null {
  const seq = echoTokens(spokenText);
  if (seq.length === 0) return null;
  const words = utterance.trim().split(/\s+/).filter(Boolean);
  // The prompt finished, then the doctor spoke: the echo is a run of words that ENDS where the
  // spoken text ends (Chrome may have missed its beginning) and covers most of it.
  let cut = 0;
  for (let j = 0; j < seq.length; j++) {
    let k = j;
    let wi = 0;
    for (; wi < words.length; wi++) {
      const toks = echoTokens(words[wi]!);
      if (toks.length === 0 || !toks.every((t, n) => seq[k + n] === t)) break;
      k += toks.length;
    }
    if (wi > cut && k === seq.length && seq.length - j >= 2 && (seq.length - j) / seq.length >= 0.6)
      cut = wi;
  }
  if (cut === 0 || cut >= words.length) return null;
  return words.slice(cut).join(" ");
}

/** stripEchoPrefixOf against whatever was spoken around [startMs, endMs] (performance.now()). */
export function stripEchoPrefix(text: string, startMs: number, endMs?: number): string | null {
  for (const spoken of spokenAround(startMs, endMs)) {
    const rest = stripEchoPrefixOf(text, spoken);
    if (rest !== null) return rest;
  }
  return null;
}

export function isSpeechGuardActive(at: number = now()): boolean {
  return speaking || at - lastEndAt < ECHO_TAIL_MS;
}

/** True only while audio is actually coming out of the speaker (not while queued/fetching). */
export function isAudioPlaying(): boolean {
  return audioActive;
}

export function subscribeSpeaking(cb: (speaking: boolean) => void): () => void {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

/** Utterance lifecycle: start when audio/fallback actually starts, end with completed true/false. */
export function subscribeSpeech(cb: (e: SpeechEvent) => void): () => void {
  speechListeners.add(cb);
  return () => {
    speechListeners.delete(cb);
  };
}

/** Synthetic `end` (completed false) for a speak effect that was skipped (e.g. muted). */
export function emitSyntheticSpeechEnd(e: { role?: VoiceRole; text: string; id?: string }): void {
  emitSpeech({
    role: e.role ?? "assistant",
    text: e.text,
    id: e.id,
    phase: "end",
    completed: false,
  });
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

const hasHint = (name: string, hint: string): boolean => {
  const n = name.toLowerCase();
  const h = hint.toLowerCase();
  let from = 0;
  for (;;) {
    const i = n.indexOf(h, from);
    if (i < 0) return false;
    // "Male" must not match inside "Female": neighbours may not be ASCII letters.
    const before = i === 0 ? "" : n[i - 1]!;
    const after = n[i + h.length] ?? "";
    if (!/[a-z]/.test(before) && !/[a-z]/.test(after)) return true;
    from = i + 1;
  }
};

/**
 * Role-aware browser voice: the role's lang + nameHints in order, then its lang prefix, then the
 * generic language pick. If the text is in another language than the role's (e.g. a Hindi line for
 * the en-GB assistant), the role's lang is ignored but its name hints still apply.
 */
export function pickRoleVoice(
  voices: SpeechSynthesisVoice[],
  lang: LangCode,
  role: VoiceRole | undefined,
): SpeechSynthesisVoice | null {
  if (!role) return pickVoice(voices, lang);
  const hint = VOICE_CAST[role].browser;
  const textPrefix = norm(lang).split("-")[0];
  const effective = norm(hint.lang).split("-")[0] === textPrefix ? hint.lang : lang;
  const want = norm(effective);
  const prefix = want.split("-")[0];
  for (const name of hint.nameHints) {
    const v = voices.find((x) => norm(x.lang) === want && hasHint(x.name, name));
    if (v) return v;
  }
  for (const name of hint.nameHints) {
    const v = voices.find((x) => norm(x.lang).split("-")[0] === prefix && hasHint(x.name, name));
    if (v) return v;
  }
  return pickVoice(voices, effective as LangCode) ?? pickVoice(voices, lang);
}
// ---------------------------------------------------------------------------
// Cloud voice (Gnani / Gemini by role, decided server-side by GET /api/tts) plus prewarmed
// static mp3s from /audio/manifest.json, played through an HTMLAudioElement. Any failure -- 204,
// HTTP error, decode error, autoplay block, cloud timeout -- falls back silently to the browser
// voices. Provider errors are never shown.
//
// Scheduler: ONE utterance plays at a time. Assistant prompts go through a FIFO queue and are
// never cut by anything except cancelSpeech(); simulator "line" speech waits for the assistant
// queue to drain and is replaced only by another line or cancelSpeech(). Every utterance has a
// failsafe so a lost `ended`/`onend` can never wedge the queue or whenAssistantIdle().
// ---------------------------------------------------------------------------

const CLOUD_TIMEOUT_MS = 6000;
/** Assistant prompts must start fast: a slow cloud call falls back to the browser voice. */
const ASSISTANT_CLOUD_TIMEOUT_MS = 2500;
const CLOUD_BACKOFF_MS = 8000;
const PRESTART_TIMEOUT_MS = 9000;
const MIN_AUDIO_BYTES = 256;
const MANIFEST_WAIT_MS = 1500;
const MAX_ASSISTANT_ITEMS = 4;

let cloudBackoffUntil = 0;
const prewarmed = new Set<string>();

export interface SpeakOpts {
  /** Voice cast entry. Defaults to "assistant" for priority "assistant"; none for "line". */
  role?: VoiceRole;
  /** "assistant" (default): FIFO, never cut. "line": simulator reading, waits for the assistant. */
  priority?: "assistant" | "line";
  /** Workflow effect id, echoed on SpeechEvents. */
  id?: string;
  /** Speech-rate multiplier (browser voice) applied on top of the role's own rate. */
  rate?: number;
}

interface Item {
  text: string;
  lang: LangCode;
  role: VoiceRole | undefined;
  priority: "assistant" | "line";
  rate?: number;
  ids: string[];
  state: "queued" | "playing" | "done";
  cancelled: boolean;
  started: boolean;
  textLogged: boolean;
  ctl: AbortController | null;
  /** Ends whatever stage the item is in (audio element / utterance); set while active. */
  stop?: () => void;
  resolvers: ((completed: boolean) => void)[];
}

const aQueue: Item[] = [];
let pendingLine: Item | null = null;
let current: Item | null = null;
let idleWaiters: (() => void)[] = [];

if (typeof window !== "undefined") void preloadTtsManifest();

/**
 * Legacy switch. The cloud path is now always attempted (prewarmed files work with no key;
 * the server answers 204 when no provider is configured), so `false` is ignored.
 */
export function setCloudTtsEnabled(_on: boolean): void {}

const isApiUrl = (url: string) => url.startsWith("/api/tts");
const failsafeMs = (text: string) => Math.max(4000, text.length * 90);

/** Warm the HTTP cache for a prompt ahead of time. Never throws, never plays. */
export function prewarmSpeech(text: string, lang: LangCode, role?: VoiceRole): void {
  if (typeof window === "undefined" || !text.trim()) return;
  const url = ttsAudioUrlSync({ text, lang, role }, getTtsManifest());
  if (!isApiUrl(url) || prewarmed.has(url) || Date.now() < cloudBackoffUntil) return;
  prewarmed.add(url);
  void fetch(url)
    .then((r) => {
      if (r.status !== 200) prewarmed.delete(url);
      return r.arrayBuffer();
    })
    .catch(() => prewarmed.delete(url));
}

/* ------------------------------ scheduler core ------------------------------ */

function assistantBusy(): boolean {
  return aQueue.length > 0 || current?.priority === "assistant";
}

/** Guard follows the queue: up from ENQUEUE of an assistant item until the queue drains. */
function syncGuard(): void {
  const want = current !== null || aQueue.length > 0;
  if (want === speaking) return;
  setSpeaking(want, !want && !windowAudible);
}

function logText(item: Item): void {
  if (item.textLogged) return;
  item.textLogged = true;
  if (openStart !== null) openText = openText ? `${openText} ${item.text}` : item.text;
}

function emitFor(item: Item, phase: "start" | "end", completed?: boolean): void {
  const ids: (string | undefined)[] = item.ids.length > 0 ? item.ids : [undefined];
  for (const id of ids) {
    emitSpeech({ role: item.role ?? "assistant", text: item.text, id, phase, completed });
  }
}

function markStart(item: Item): void {
  if (item.started) return;
  item.started = true;
  windowAudible = true;
  audioActive = true;
  emitFor(item, "start");
}

function cancelItem(item: Item): void {
  if (item.cancelled) return;
  item.cancelled = true;
  item.ctl?.abort();
  try {
    item.stop?.();
  } catch {
    /* ignore */
  }
}

function settleItem(item: Item, completed: boolean): void {
  if (item.state === "done") return;
  item.state = "done";
  if (item.started || item.ids.length > 0) emitFor(item, "end", completed);
  const rs = item.resolvers;
  item.resolvers = [];
  rs.forEach((r) => r(completed));
}

/** Drop an item that never started (queue overflow, replaced line, cancelSpeech). */
function dropItem(item: Item): void {
  item.cancelled = true;
  settleItem(item, false);
}

function finishItem(item: Item, completed: boolean): void {
  const wasCurrent = current === item;
  if (wasCurrent) current = null;
  if (wasCurrent || current === null) audioActive = false;
  settleItem(item, completed);
  pump();
}

function begin(item: Item): void {
  current = item;
  item.state = "playing";
  syncGuard();
  logText(item);
}

function pump(): void {
  if (current === null) {
    let next: Item | null = aQueue.shift() ?? null;
    if (!next && pendingLine) {
      next = pendingLine;
      pendingLine = null;
    }
    if (next) {
      begin(next);
      void run(next);
    }
  }
  syncGuard();
  if (!assistantBusy() && idleWaiters.length > 0) {
    const w = idleWaiters;
    idleWaiters = [];
    w.forEach((r) => r());
  }
}

async function run(item: Item): Promise<void> {
  const failsafe = failsafeMs(item.text);
  let completed = false;
  let hard: ReturnType<typeof setTimeout> | undefined;
  try {
    completed = await Promise.race([
      playItem(item, failsafe),
      new Promise<boolean>((resolve) => {
        // Absolute backstop: whatever stage hangs, the queue and whenAssistantIdle() move on.
        hard = setTimeout(
          () => {
            cancelItem(item);
            resolve(false);
          },
          failsafe * 2 + 20_000,
        );
      }),
    ]);
  } catch {
    completed = false;
  } finally {
    clearTimeout(hard);
  }
  finishItem(item, completed);
}

function makeItem(text: string, lang: LangCode, opts: SpeakOpts | undefined): Item {
  const priority = opts?.priority ?? "assistant";
  return {
    text,
    lang,
    role: opts?.role ?? (priority === "assistant" ? "assistant" : undefined),
    priority,
    rate: opts?.rate,
    ids: opts?.id !== undefined ? [opts.id] : [],
    state: "queued",
    cancelled: false,
    started: false,
    textLogged: false,
    ctl: null,
    resolvers: [],
  };
}

function enqueue(text: string, lang: LangCode, opts?: SpeakOpts): Promise<boolean> {
  if (!text.trim()) return Promise.resolve(false);
  const item = makeItem(text, lang, opts);

  if (item.priority === "assistant") {
    const key = normalizeTtsText(text);
    const dup = aQueue.find(
      (q) => q.lang === lang && q.role === item.role && normalizeTtsText(q.text) === key,
    );
    if (dup) {
      return new Promise<boolean>((resolve) => {
        dup.resolvers.push(resolve);
        for (const id of item.ids) if (!dup.ids.includes(id)) dup.ids.push(id);
      });
    }
  }

  return new Promise<boolean>((resolve) => {
    item.resolvers.push(resolve);
    if (item.priority === "assistant") {
      aQueue.push(item);
      while (
        aQueue.length + (current?.priority === "assistant" ? 1 : 0) > MAX_ASSISTANT_ITEMS &&
        aQueue.length > 1
      ) {
        dropItem(aQueue.shift() as Item); // oldest non-playing
      }
      syncGuard(); // window starts NOW, before any fetch
      logText(item);
    } else {
      if (pendingLine) dropItem(pendingLine);
      pendingLine = item;
      if (current?.priority === "line") cancelItem(current);
    }
    pump();
  });
}

/** Resolves when no assistant utterance is queued or playing. Never hangs (failsafes). */
export function whenAssistantIdle(): Promise<void> {
  if (!assistantBusy()) return Promise.resolve();
  return new Promise<void>((resolve) => {
    idleWaiters.push(resolve);
  });
}

/** Clears BOTH channels (mute, simulator stop). Everything pending settles with completed=false. */
export function cancelSpeech(): void {
  const queued = aQueue.splice(0);
  queued.forEach(dropItem);
  if (pendingLine) {
    dropItem(pendingLine);
    pendingLine = null;
  }
  const c = current;
  current = null;
  audioActive = false;
  if (c) cancelItem(c);
  const s = synth();
  if (s) {
    try {
      s.cancel();
    } catch {
      /* ignore */
    }
  }
  syncGuard();
  pump();
}

/* ------------------------------ playback stages ------------------------------ */

/**
 * Plays `el` (src already set) synchronously from the caller's stack. `played` is false only if
 * audio never started (caller falls back to the browser voice); `completed` only on a real
 * `ended`. A stuck element is force-resolved by the failsafe (completed=false, played=true so
 * half-heard audio is never re-spoken).
 */
function playElement(
  item: Item,
  el: HTMLAudioElement,
  failsafe: number,
  cleanup?: () => void,
): Promise<{ played: boolean; completed: boolean }> {
  return new Promise((resolve) => {
    let started = false;
    let settled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const finish = (completed: boolean) => {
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
      if (item.stop === stop) item.stop = undefined;
      resolve({ played: started || completed, completed });
    };
    const onPlaying = () => {
      if (started) return;
      started = true;
      markStart(item);
      clearTimeout(timer);
      const d = Number.isFinite(el.duration) && el.duration > 0 ? el.duration * 1000 : 30_000;
      timer = setTimeout(() => finish(false), Math.max(failsafe, d + 1500));
    };
    const onEnded = () => finish(true);
    const onError = () => finish(false);
    const stop = () => finish(false);

    el.addEventListener("playing", onPlaying);
    el.addEventListener("ended", onEnded);
    el.addEventListener("error", onError);
    timer = setTimeout(() => finish(false), Math.min(PRESTART_TIMEOUT_MS, failsafe));
    item.stop = stop;

    try {
      const p = el.play();
      if (p && typeof p.catch === "function") p.catch(() => finish(false));
    } catch {
      finish(false);
    }
  });
}

/** GET the cloud audio; blob is null on 204 / any error / non-audio body. Never throws. */
async function fetchAudioBlob(
  url: string,
  ctl: AbortController,
  timeoutMs: number,
): Promise<{ blob: Blob | null; timedOut: boolean }> {
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    ctl.abort();
  }, timeoutMs);
  try {
    const res = await fetch(url, { signal: ctl.signal });
    if (res.status !== 200) return { blob: null, timedOut };
    const type = res.headers.get("content-type") ?? "";
    if (type && !type.startsWith("audio/")) return { blob: null, timedOut };
    const blob = await res.blob();
    return { blob: blob.size >= MIN_AUDIO_BYTES ? blob : null, timedOut };
  } catch {
    return { blob: null, timedOut };
  } finally {
    clearTimeout(timer);
  }
}

/** Browser speechSynthesis path with a failsafe; resolves completed=true only on onend. */
async function speakBrowser(item: Item, failsafe: number): Promise<boolean> {
  const s = synth();
  if (!s || typeof SpeechSynthesisUtterance === "undefined") return false;
  try {
    const voices = await loadVoices(s);
    if (item.cancelled) return false;
    try {
      s.cancel(); // clear stale utterances only; we are the single active speaker
    } catch {
      /* ignore */
    }
    return await new Promise<boolean>((resolve) => {
      let settled = false;
      const finish = (completed: boolean) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (item.stop === stop) item.stop = undefined;
        if (!completed) {
          try {
            s.cancel(); // stuck or cut: free the synthesizer
          } catch {
            /* ignore */
          }
        }
        resolve(completed);
      };
      const stop = () => finish(false);
      const timer = setTimeout(() => finish(false), failsafe);
      const u = new SpeechSynthesisUtterance(item.text);
      const cast = item.role ? VOICE_CAST[item.role].browser : null;
      u.lang = item.lang;
      u.rate = cast ? cast.rate * (item.rate ?? 1) : (item.rate ?? 0.95);
      if (cast) u.pitch = cast.pitch;
      const voice = pickRoleVoice(voices, item.lang, item.role);
      if (voice) {
        u.voice = voice;
        u.lang = voice.lang;
      }
      u.onstart = () => markStart(item);
      u.onend = () => finish(true);
      u.onerror = () => finish(false);
      item.stop = stop;
      try {
        s.speak(u);
      } catch {
        finish(false);
      }
    });
  } catch {
    return false;
  }
}

function urlWithin(req: TtsRequest, ms: number): Promise<string> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([
    ttsAudioUrl(req),
    // Manifest fetch hung: assume nothing is prewarmed rather than stall the prompt.
    new Promise<string>((resolve) => {
      timer = setTimeout(() => resolve(ttsAudioUrlSync(req, getTtsManifest())), ms);
    }),
  ]).finally(() => clearTimeout(timer));
}

async function playItem(item: Item, failsafe: number): Promise<boolean> {
  if (typeof window !== "undefined" && typeof Audio !== "undefined") {
    const url = await urlWithin(
      { text: item.text, lang: item.lang, role: item.role },
      MANIFEST_WAIT_MS,
    );
    if (item.cancelled) return false;
    if (!isApiUrl(url) || Date.now() >= cloudBackoffUntil) {
      const ctl = new AbortController();
      item.ctl = ctl;
      const cloudMs =
        item.priority === "assistant" && isApiUrl(url)
          ? ASSISTANT_CLOUD_TIMEOUT_MS
          : CLOUD_TIMEOUT_MS;
      const { blob, timedOut } = await fetchAudioBlob(url, ctl, cloudMs);
      item.ctl = null;
      if (item.cancelled) return false;
      if (blob) {
        const objectUrl = URL.createObjectURL(blob);
        const el = new Audio();
        el.src = objectUrl;
        const r = await playElement(item, el, failsafe, () => URL.revokeObjectURL(objectUrl));
        if (r.played || item.cancelled) return r.completed;
      }
      // A slow (not broken) cloud for an assistant prompt must not poison the next prompt.
      if (isApiUrl(url) && !(timedOut && item.priority === "assistant")) {
        cloudBackoffUntil = Date.now() + CLOUD_BACKOFF_MS;
      }
    }
  }
  return speakBrowser(item, failsafe);
}

/* --------------------------------- public API --------------------------------- */

/**
 * Speech with a result: resolves when the utterance ends (or is dropped/cancelled);
 * `completed` is true only when it played to the end.
 */
export async function speakDetailed(
  text: string,
  lang: LangCode,
  opts?: SpeakOpts,
): Promise<{ completed: boolean }> {
  return { completed: await enqueue(text, lang, opts) };
}

/**
 * Workflow speech (non-gesture). Default: assistant channel (FIFO, never cut off by simulator
 * lines). Pass `{ priority: "line", role }` for simulator doctor/patient reading.
 */
export async function speak(text: string, lang: LangCode, opts?: SpeakOpts): Promise<void> {
  await enqueue(text, lang, opts);
}

/**
 * Gesture-safe playback for tap handlers (Family Explainer "Listen"). Sets the audio src from
 * the already-loaded manifest and calls play() synchronously, which iOS Safari requires.
 * Replaces everything currently speaking. On any failure it silently falls back to the browser
 * voice. Returns the element so the caller can pause it or observe progress.
 */
export function playTtsInGesture(req: TtsRequest): HTMLAudioElement {
  cancelSpeech();
  const item = makeItem(req.text, req.lang, { priority: "line", role: req.role });
  const failsafe = failsafeMs(req.text);
  begin(item);

  const el = new Audio();
  el.preload = "auto";
  el.src = ttsAudioUrlSync(req, getTtsManifest());
  void (async () => {
    let completed = false;
    try {
      const r = await playElement(item, el, failsafe); // play() runs synchronously here
      completed = r.completed;
      if (!r.played && !item.cancelled) completed = await speakBrowser(item, failsafe);
    } catch {
      completed = false;
    }
    finishItem(item, completed);
  })();
  return el;
}
