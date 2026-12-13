/* oxlint-disable unicorn/prefer-add-event-listener -- socket handlers use onX = fn and are detached with onX = null */
import type { LangCode } from "@/lib/clinical/types";
import { chunkDbfs, int16ToBase64 } from "./pcm16";
import type { Recognizer, RecognizerErrorCode, RecognizerOptions } from "./speech-recognition";
import { isAudioPlaying } from "./tts";

/**
 * Streaming speech-to-text over Gemini Live (`gemini-transcribe-live-1`) behind the shared
 * `Recognizer` interface. A server route mints a single-use token; the browser then talks to the
 * constrained WebSocket directly. Language is auto-detected, so `setLang` is a no-op.
 * Provider/close-reason text is never surfaced; failures map to "network" or "denied".
 */

export interface MicSource {
  onChunk(cb: (i16: Int16Array) => void): void;
  close(): void;
}

export interface SocketLike {
  readyState: number;
  send(data: string): void;
  close(): void;
  onopen: ((ev?: unknown) => void) | null;
  onmessage: ((ev: { data: unknown }) => void) | null;
  onerror: ((ev?: unknown) => void) | null;
  onclose: ((ev?: unknown) => void) | null;
}

export interface FetchResponseLike {
  ok: boolean;
  json(): Promise<unknown>;
}

export interface GeminiDeps {
  fetch: (url: string, init?: RequestInit) => Promise<FetchResponseLike>;
  WebSocket: new (url: string) => SocketLike;
  openMic: () => Promise<MicSource>;
  isAudioPlaying: () => boolean;
  now: () => number;
  setTimeout: (fn: () => void, ms: number) => unknown;
  clearTimeout: (id: unknown) => void;
}

const WS_BASE =
  "wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContentConstrained";
const TOKEN_ENDPOINT = "/api/stt-token";
const WS_OPEN = 1;
const STARTUP_WATCHDOG_MS = 6000;
const TOKEN_FETCH_TIMEOUT_MS = 8000;
const SESSION_MAX_MS = 9 * 60_000;
const RETIRE_GRACE_MS = 1500;
const RECONNECT_WINDOW_MS = 60_000;
const MAX_RECONNECTS_PER_WINDOW = 3;
const FINAL_CONFIDENCE = 0.9;
/** A chunk louder than this counts as speech (soft speech after browser auto-gain is about -45). */
const SPEECH_DBFS = -55;
/** Keep streaming this long after the last speech chunk, so the server's VAD sees the pause. */
const HANGOVER_MS = 2000;
/** Chunks (100 ms each) kept from before speech starts, so the first syllable isn't clipped. */
const PRE_ROLL_CHUNKS = 3;
/** While idle, one chunk this often keeps the session alive. */
const KEEPALIVE_MS = 3000;

const LANG_MAP: Record<string, LangCode> = {
  hi: "hi-IN",
  mr: "mr-IN",
  en: "en-IN",
  ta: "ta-IN",
  te: "te-IN",
  kn: "kn-IN",
  gu: "gu-IN",
  ml: "ml-IN",
};

export function mapLanguageCode(code: unknown): LangCode | undefined {
  if (typeof code !== "string") return undefined;
  return LANG_MAP[code.toLowerCase().split("-")[0]];
}

export async function openBrowserMic(): Promise<MicSource> {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: {
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
      channelCount: 1,
    },
  });
  let ctx: AudioContext | null = null;
  try {
    ctx = new AudioContext({ sampleRate: 16000 });
    await ctx.audioWorklet.addModule("/worklets/pcm16-worklet.js");
    const source = ctx.createMediaStreamSource(stream);
    const node = new AudioWorkletNode(ctx, "pcm16-chunker");
    const mute = ctx.createGain();
    mute.gain.value = 0;
    source.connect(node);
    node.connect(mute);
    mute.connect(ctx.destination);
    let cb: ((i16: Int16Array) => void) | null = null;
    node.port.onmessage = (ev: MessageEvent<Int16Array>) => cb?.(ev.data);
    return {
      onChunk(fn) {
        cb = fn;
      },
      close() {
        cb = null;
        node.port.onmessage = null;
        for (const t of stream.getTracks()) t.stop();
        try {
          source.disconnect();
          node.disconnect();
          mute.disconnect();
        } catch {
          // already disconnected
        }
        void ctx?.close().catch(() => {});
      },
    };
  } catch (err) {
    for (const t of stream.getTracks()) t.stop();
    void ctx?.close().catch(() => {});
    throw err;
  }
}

function defaultDeps(): GeminiDeps {
  return {
    fetch: (url, init) => globalThis.fetch(url, init),
    // The class itself: it is called with `new`, so it can't be wrapped in an arrow function.
    WebSocket: globalThis.WebSocket as unknown as GeminiDeps["WebSocket"],
    openMic: openBrowserMic,
    isAudioPlaying,
    now: () => Date.now(),
    setTimeout: (fn, ms) => globalThis.setTimeout(fn, ms),
    clearTimeout: (id) => globalThis.clearTimeout(id as ReturnType<typeof setTimeout>),
  };
}

interface Session {
  ws: SocketLike;
  ready: boolean;
  /** Replaced by a newer session; its remaining messages still count but its close is ignored. */
  retired: boolean;
  watchdog: unknown;
  maxAge: unknown;
  retireTimer: unknown;
  queue: Promise<void>;
}

interface Run {
  stopped: boolean;
  mic: MicSource | null;
  active: Session | null;
  pending: Session | null;
  connecting: boolean;
  hasTranscript: boolean;
  stateOn: boolean;
  reconnectAt: number[];
}

function isDenied(err: unknown): boolean {
  const name = (err as { name?: unknown } | null)?.name;
  return name === "NotAllowedError" || name === "SecurityError";
}

async function frameToText(data: unknown): Promise<string | null> {
  if (typeof data === "string") return data;
  if (typeof Blob !== "undefined" && data instanceof Blob) return data.text();
  if (data instanceof ArrayBuffer) return new TextDecoder().decode(data);
  if (ArrayBuffer.isView(data)) {
    return new TextDecoder().decode(new Uint8Array(data.buffer, data.byteOffset, data.byteLength));
  }
  return null;
}

function closeSocket(s: Session) {
  s.ws.onopen = null;
  s.ws.onmessage = null;
  s.ws.onerror = null;
  s.ws.onclose = null;
  try {
    s.ws.close();
  } catch {
    // already closed
  }
}

export function createGeminiRecognizer(
  opts: RecognizerOptions,
  overrides: Partial<GeminiDeps> = {},
): Recognizer {
  const deps: GeminiDeps = { ...defaultDeps(), ...overrides };
  let run: Run | null = null;

  const hasSocket = overrides.WebSocket !== undefined || typeof WebSocket !== "undefined";
  const hasMic =
    overrides.openMic !== undefined ||
    (typeof navigator !== "undefined" &&
      !!navigator.mediaDevices?.getUserMedia &&
      typeof AudioWorkletNode !== "undefined");
  const supported = hasSocket && hasMic;

  function clearSessionTimers(s: Session) {
    deps.clearTimeout(s.watchdog);
    deps.clearTimeout(s.maxAge);
    deps.clearTimeout(s.retireTimer);
  }

  function dispose(r: Run, graceful: boolean) {
    r.stopped = true;
    for (const s of [r.active, r.pending]) {
      if (!s) continue;
      clearSessionTimers(s);
      if (graceful && s.ready && s.ws.readyState === WS_OPEN) {
        try {
          s.ws.send(JSON.stringify({ realtimeInput: { audioStreamEnd: true } }));
        } catch {
          // socket gone
        }
      }
      closeSocket(s);
    }
    r.active = null;
    r.pending = null;
    r.mic?.close();
    r.mic = null;
  }

  function fail(r: Run, code: RecognizerErrorCode) {
    if (r.stopped) return;
    const wasOn = r.stateOn;
    dispose(r, false);
    if (wasOn) opts.onStateChange?.(false);
    opts.onError(code);
  }

  async function fetchToken(): Promise<{ token: string; setup: unknown } | null> {
    const ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
    const timer = deps.setTimeout(() => ctrl?.abort(), TOKEN_FETCH_TIMEOUT_MS);
    try {
      const res = await deps.fetch(TOKEN_ENDPOINT, { method: "POST", signal: ctrl?.signal });
      if (!res.ok) return null;
      const body = (await res.json()) as { ok?: unknown; token?: unknown; setup?: unknown };
      if (body.ok !== true || typeof body.token !== "string" || !body.token || !body.setup) {
        return null;
      }
      return { token: body.token, setup: body.setup };
    } catch {
      return null;
    } finally {
      deps.clearTimeout(timer);
    }
  }

  /** A session ended without being replaced: reconnect if we already heard speech, else give up. */
  function onSessionEnd(r: Run, s: Session) {
    if (r.stopped || s.retired) return;
    clearSessionTimers(s);
    const wasActive = r.active === s;
    if (!wasActive && r.pending !== s) return;
    closeSocket(s);
    if (wasActive) r.active = null;
    else r.pending = null;
    if (!r.hasTranscript) {
      fail(r, "network");
      return;
    }
    reconnect(r);
  }

  function reconnect(r: Run) {
    if (r.stopped || r.pending || r.connecting) return;
    const t = deps.now();
    r.reconnectAt = r.reconnectAt.filter((x) => t - x < RECONNECT_WINDOW_MS);
    if (r.reconnectAt.length >= MAX_RECONNECTS_PER_WINDOW) {
      fail(r, "network");
      return;
    }
    r.reconnectAt.push(t);
    void startSession(r);
  }

  function handleMessage(r: Run, s: Session, msg: Record<string, unknown>) {
    if (r.stopped) return;
    if (msg.setupComplete !== undefined) {
      if (s.ready) return;
      s.ready = true;
      deps.clearTimeout(s.watchdog);
      s.maxAge = deps.setTimeout(() => {
        if (!r.stopped && r.active === s) reconnect(r);
      }, SESSION_MAX_MS);
      if (r.pending === s) {
        const old = r.active;
        r.pending = null;
        r.active = s;
        if (old) retire(old);
      } else if (!r.active) {
        r.active = s;
      }
      if (!r.stateOn) {
        r.stateOn = true;
        opts.onStateChange?.(true);
      }
      return;
    }
    if (msg.goAway !== undefined) {
      if (r.active === s) reconnect(r);
      return;
    }
    const sc = msg.serverContent as
      | {
          interimInputTranscription?: { text?: unknown };
          inputTranscription?: { text?: unknown; languageCode?: unknown };
        }
      | undefined;
    if (!sc) return;
    const interim = sc.interimInputTranscription?.text;
    if (typeof interim === "string" && interim.trim()) {
      r.hasTranscript = true;
      opts.onInterim(interim);
    }
    const fin = sc.inputTranscription;
    if (fin && typeof fin.text === "string") {
      const text = fin.text.trim();
      if (text) {
        r.hasTranscript = true;
        opts.onFinal(text, FINAL_CONFIDENCE, mapLanguageCode(fin.languageCode));
      }
    }
  }

  function retire(old: Session) {
    old.retired = true;
    deps.clearTimeout(old.watchdog);
    deps.clearTimeout(old.maxAge);
    if (old.ws.readyState === WS_OPEN) {
      try {
        old.ws.send(JSON.stringify({ realtimeInput: { audioStreamEnd: true } }));
      } catch {
        // socket gone
      }
    }
    // Let trailing finals drain, then close.
    old.retireTimer = deps.setTimeout(() => closeSocket(old), RETIRE_GRACE_MS);
  }

  async function startSession(r: Run): Promise<void> {
    r.connecting = true;
    const creds = await fetchToken();
    r.connecting = false;
    if (r.stopped) return;
    if (!creds) {
      if (r.active && r.hasTranscript) return; // keep the live session; the next trigger retries
      fail(r, "network");
      return;
    }

    let ws: SocketLike;
    try {
      ws = new deps.WebSocket(`${WS_BASE}?access_token=${encodeURIComponent(creds.token)}`);
    } catch {
      fail(r, "network");
      return;
    }
    const s: Session = {
      ws,
      ready: false,
      retired: false,
      watchdog: null,
      maxAge: null,
      retireTimer: null,
      queue: Promise.resolve(),
    };
    r.pending = s;
    s.watchdog = deps.setTimeout(() => {
      if (r.stopped || s.ready) return;
      onSessionEnd(r, s);
    }, STARTUP_WATCHDOG_MS);

    ws.onopen = () => {
      if (r.stopped || s.retired) return;
      try {
        ws.send(JSON.stringify({ setup: creds.setup }));
      } catch {
        onSessionEnd(r, s);
      }
    };
    ws.onmessage = (ev) => {
      s.queue = s.queue
        .then(async () => {
          const text = await frameToText(ev.data);
          if (text === null || r.stopped) return undefined;
          const msg = JSON.parse(text) as unknown;
          if (msg && typeof msg === "object") handleMessage(r, s, msg as Record<string, unknown>);
          return undefined;
        })
        .catch(() => {
          // malformed frame: ignore
        });
    };
    ws.onerror = () => onSessionEnd(r, s);
    ws.onclose = () => onSessionEnd(r, s);
  }

  async function begin(r: Run): Promise<void> {
    // Mic first: the permission prompt can outlast the token's 60 s new-session window.
    let mic: MicSource;
    try {
      mic = await deps.openMic();
    } catch (err) {
      fail(r, isDenied(err) ? "denied" : "network");
      return;
    }
    if (r.stopped) {
      mic.close();
      return;
    }
    r.mic = mic;
    // Silence gate (cost): Gemini bills streamed audio, and a mic left open mostly hears silence.
    // Send speech, a short pre-roll before it and a hangover after it (so the server's VAD sees the
    // pause and finalises), plus a rare keep-alive chunk while idle.
    const preRoll: Int16Array[] = [];
    let lastLoudAt = -Infinity;
    let lastSentAt = -Infinity;
    const send = (i16: Int16Array): boolean => {
      const s = r.active;
      if (!s || !s.ready || s.ws.readyState !== WS_OPEN) return false;
      s.ws.send(
        JSON.stringify({
          realtimeInput: {
            audio: { data: int16ToBase64(i16), mimeType: "audio/pcm;rate=16000" },
          },
        }),
      );
      return true;
    };
    mic.onChunk((i16) => {
      if (r.stopped || deps.isAudioPlaying()) return;
      const t = deps.now();
      if (chunkDbfs(i16) > SPEECH_DBFS) {
        if (t - lastLoudAt >= HANGOVER_MS) {
          for (const c of preRoll.splice(0)) send(c);
        }
        lastLoudAt = t;
      }
      if (t - lastLoudAt < HANGOVER_MS || t - lastSentAt >= KEEPALIVE_MS) {
        if (send(i16)) lastSentAt = t;
        return;
      }
      preRoll.push(i16);
      if (preRoll.length > PRE_ROLL_CHUNKS) preRoll.shift();
    });
    await startSession(r);
  }

  return {
    isSupported: supported,
    start() {
      if (run && !run.stopped) return;
      const r: Run = {
        stopped: false,
        mic: null,
        active: null,
        pending: null,
        connecting: false,
        hasTranscript: false,
        stateOn: false,
        reconnectAt: [],
      };
      run = r;
      void begin(r);
    },
    stop() {
      const r = run;
      if (!r || r.stopped) return;
      dispose(r, true);
      opts.onStateChange?.(false);
    },
    setLang() {
      // Auto-detect: nothing to do.
    },
  };
}
