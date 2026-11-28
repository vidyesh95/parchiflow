import type { LangCode } from "@/lib/clinical/types";

const ECHO_TAIL_MS = 350;

let speaking = false;
let lastEndAt = -Infinity;
const listeners = new Set<(speaking: boolean) => void>();

function now(): number {
  return typeof performance !== "undefined" ? performance.now() : Date.now();
}

function setSpeaking(v: boolean): void {
  if (speaking === v) return;
  speaking = v;
  if (!v) lastEndAt = now();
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

function pickVoice(voices: SpeechSynthesisVoice[], lang: LangCode): SpeechSynthesisVoice | null {
  const want = norm(lang);
  const prefix = want.split("-")[0];
  return (
    voices.find((v) => norm(v.lang) === want) ??
    voices.find((v) => norm(v.lang).split("-")[0] === prefix) ??
    voices.find((v) => norm(v.lang) === "en-in") ??
    voices.find((v) => norm(v.lang).startsWith("en")) ??
    null
  );
}

export function cancelSpeech(): void {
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
  const s = synth();
  if (!s || typeof SpeechSynthesisUtterance === "undefined" || !text.trim()) return;
  try {
    const voices = await loadVoices(s);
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
      u.rate = opts?.rate ?? 1;
      const voice = pickVoice(voices, lang);
      if (voice) {
        u.voice = voice;
        u.lang = voice.lang;
      }
      u.onstart = () => setSpeaking(true);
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
