/* oxlint-disable unicorn/prefer-add-event-listener -- recognizer handlers rely on r.onX = fn replacing the previous handler and r.onX = null on detach; addEventListener could stack duplicates */
import type { LangCode } from "@/lib/clinical/types";

export type RecognizerErrorCode =
  | "unsupported"
  | "denied"
  | "network"
  | "no-speech"
  | "aborted"
  | "unknown";

export interface RecognizerOptions {
  lang: LangCode;
  onInterim(text: string): void;
  onFinal(text: string, confidence: number, lang?: LangCode): void;
  onError(code: RecognizerErrorCode): void;
  onStateChange?(running: boolean): void;
}

export interface Recognizer {
  start(): void;
  stop(): void;
  setLang(lang: LangCode): void;
  isSupported: boolean;
}

interface SRAlternative {
  transcript: string;
  confidence: number;
}
interface SRResult {
  readonly length: number;
  readonly isFinal: boolean;
  [index: number]: SRAlternative;
}
interface SRResultList {
  readonly length: number;
  [index: number]: SRResult;
}
interface SREvent {
  resultIndex: number;
  results: SRResultList;
}
interface SRErrorEvent {
  error: string;
}
interface SRInstance {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onerror: ((e: SRErrorEvent) => void) | null;
  onresult: ((e: SREvent) => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}
type SRCtor = new () => SRInstance;

function getCtor(): SRCtor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: SRCtor; webkitSpeechRecognition?: SRCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

// Short: Chrome is deaf between sessions, so every ms here can swallow words.
const RESTART_BACKOFF_MS = 50;
const MAX_RESTARTS_PER_MIN = 20;

/** Joins non-final result chunks into one interim string. */
export function joinInterimParts(parts: string[]): string {
  return parts
    .map((p) => p.trim())
    .filter(Boolean)
    .join(" ");
}

export function createRecognizer(opts: RecognizerOptions): Recognizer {
  const Ctor = getCtor();
  if (!Ctor) {
    return {
      isSupported: false,
      start() {
        opts.onError("unsupported");
      },
      stop() {},
      setLang() {},
    };
  }

  let lang = opts.lang;
  let wantRunning = false;
  let running = false;
  let rec: SRInstance | null = null;
  let restartTimer: ReturnType<typeof setTimeout> | null = null;
  let restartStamps: number[] = [];
  /** Latest interim text with no final yet; recovered if the session ends first. */
  let pendingInterim = "";

  const flushPending = () => {
    const text = pendingInterim;
    pendingInterim = "";
    if (!text) return;
    try {
      opts.onFinal(text, 0.5);
    } catch {
      /* callback errors must not kill recognition */
    }
  };

  const setRunning = (v: boolean) => {
    if (running === v) return;
    running = v;
    opts.onStateChange?.(v);
  };

  const clearRestart = () => {
    if (restartTimer) {
      clearTimeout(restartTimer);
      restartTimer = null;
    }
  };

  const detach = (r: SRInstance) => {
    r.onstart = r.onend = r.onerror = r.onresult = null;
  };

  const launch = () => {
    clearRestart();
    if (!wantRunning) return;
    let r: SRInstance;
    try {
      r = new Ctor();
    } catch {
      wantRunning = false;
      opts.onError("unknown");
      return;
    }
    r.lang = lang;
    r.continuous = true;
    r.interimResults = true;
    r.maxAlternatives = 1;
    r.onstart = () => setRunning(true);
    r.onresult = (e) => {
      try {
        // Interim text = every non-final result from resultIndex on, joined, so a
        // command split across two results ("write" | "parchi") is seen whole.
        // Never join earlier results: in continuous mode that would replay old commands.
        const interimParts: string[] = [];
        for (let i = e.resultIndex; i < e.results.length; i++) {
          const res = e.results[i];
          const alt = res[0];
          if (!alt) continue;
          const text = alt.transcript.trim();
          if (!text) continue;
          if (res.isFinal) {
            pendingInterim = "";
            interimParts.length = 0;
            opts.onFinal(text, alt.confidence || 0);
          } else {
            interimParts.push(text);
          }
        }
        if (interimParts.length > 0) {
          const joined = joinInterimParts(interimParts);
          pendingInterim = joined;
          opts.onInterim(joined);
        }
      } catch {
        /* callback errors must not kill recognition */
      }
    };
    r.onerror = (e) => {
      switch (e.error) {
        case "not-allowed":
        case "service-not-allowed":
          wantRunning = false;
          opts.onError("denied");
          break;
        case "network":
          opts.onError("network");
          break;
        case "no-speech":
          opts.onError("no-speech");
          break;
        case "aborted":
          opts.onError("aborted");
          break;
        default:
          opts.onError("unknown");
      }
    };
    r.onend = () => {
      if (rec === r) rec = null;
      flushPending();
      setRunning(false);
      if (!wantRunning) return;
      const t = Date.now();
      restartStamps = restartStamps.filter((s) => t - s < 60_000);
      if (restartStamps.length >= MAX_RESTARTS_PER_MIN) {
        wantRunning = false;
        opts.onError("unknown");
        return;
      }
      restartStamps.push(t);
      restartTimer = setTimeout(launch, RESTART_BACKOFF_MS);
    };
    rec = r;
    try {
      r.start();
    } catch {
      // e.g. InvalidStateError if already started; retry via backoff
      rec = null;
      detach(r);
      restartTimer = setTimeout(launch, RESTART_BACKOFF_MS);
    }
  };

  return {
    isSupported: true,
    start() {
      if (wantRunning) return;
      wantRunning = true;
      restartStamps = [];
      launch();
    },
    stop() {
      wantRunning = false;
      clearRestart();
      const r = rec;
      if (r) {
        if (pendingInterim) {
          // Recover the pending words now; ignore the late final stop() may emit for them.
          flushPending();
          r.onresult = null;
        }
        try {
          r.stop();
        } catch {
          /* ignore */
        }
      }
    },
    setLang(next) {
      if (next === lang) return;
      lang = next;
      if (!wantRunning) return;
      clearRestart();
      const r = rec;
      if (r) {
        // abort() drops pending results, so recover them first.
        flushPending();
        // onend will relaunch with the new lang
        try {
          r.abort();
        } catch {
          /* ignore */
        }
      } else {
        launch();
      }
    },
  };
}
