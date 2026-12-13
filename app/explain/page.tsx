"use client";

/* oxlint-disable unicorn/prefer-add-event-listener -- handlers are assigned with el.onX = fn (replaces the previous one) and cleared with null so narration never stacks duplicate callbacks */
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { decodeExplain, encodeExplain, EXPLAIN_LANGS, withExplainLang } from "@/lib/explain/codec";
import { composeExplain, explainUi } from "@/lib/explain/compose";
import { getTtsManifest, preloadTtsManifest, ttsAudioUrlSync } from "@/lib/audio/tts-client";
import type { ExplainLang } from "@/lib/contracts";
import type { LangCode } from "@/lib/clinical/types";

function subscribeHash(cb: () => void): () => void {
  window.addEventListener("hashchange", cb);
  return () => window.removeEventListener("hashchange", cb);
}
const getHash = () => window.location.hash;
const getServerHash = () => "";

function fontFor(lang: ExplainLang): string {
  return lang === "hi" || lang === "mr" ? "font-deva" : "";
}

/** Speaks chunks with the browser's own voices. Never throws. */
function speakWithBrowser(
  chunks: string[],
  lang: LangCode,
  isCurrent: () => boolean,
  onDone: () => void,
): void {
  try {
    const synth = window.speechSynthesis;
    if (!synth || chunks.length === 0) return onDone();
    synth.cancel();
    const voice = synth
      .getVoices()
      .find((v) =>
        v.lang.replace("_", "-").toLowerCase().startsWith(lang.slice(0, 2).toLowerCase()),
      );
    chunks.forEach((text, i) => {
      const u = new SpeechSynthesisUtterance(text);
      u.lang = lang;
      if (voice) u.voice = voice;
      const last = i === chunks.length - 1;
      u.onend = () => {
        if (last && isCurrent()) onDone();
      };
      u.onerror = () => {
        if (last && isCurrent()) onDone();
      };
      synth.speak(u);
    });
  } catch {
    onDone();
  }
}

export default function ExplainPage() {
  const hash = useSyncExternalStore(subscribeHash, getHash, getServerHash);
  const payload = useMemo(() => decodeExplain(hash), [hash]);
  const composed = useMemo(() => (payload ? composeExplain(payload) : null), [payload]);

  const [playing, setPlaying] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const runRef = useRef(0);

  useEffect(() => {
    void preloadTtsManifest();
  }, []);

  useEffect(() => {
    if (composed) document.title = `${composed.ui.pageTitle} · ParchiFlow`;
  }, [composed]);

  const stop = useCallback(() => {
    runRef.current += 1;
    const a = audioRef.current;
    if (a) {
      a.onended = null;
      a.onerror = null;
      a.pause();
    }
    try {
      window.speechSynthesis?.cancel();
    } catch {
      /* ignore */
    }
    setPlaying(false);
  }, []);

  // Stop narration when the language/content changes or the page unmounts.
  // oxlint-disable-next-line react/exhaustive-effect-dependencies -- hash is deliberately extra: stop narration whenever the content/language changes
  useEffect(() => stop, [stop, hash]);

  const listen = () => {
    if (!composed) return;
    if (playing) return stop();
    const chunks = composed.spokenChunks;
    const lang = composed.lang;
    const run = ++runRef.current;
    const isCurrent = () => runRef.current === run;
    const finish = () => {
      if (isCurrent()) setPlaying(false);
    };
    setPlaying(true);

    const fallback = (from: number) => {
      if (!isCurrent()) return;
      const a = audioRef.current;
      if (a) {
        a.onended = null;
        a.onerror = null;
        a.pause();
      }
      speakWithBrowser(chunks.slice(from), lang, isCurrent, finish);
    };

    // One reused element: iOS only unlocks playback for src/play() set inside the tap itself.
    const audio = audioRef.current ?? new Audio();
    audioRef.current = audio;
    const playChunk = (i: number) => {
      if (!isCurrent()) return;
      if (i >= chunks.length) return finish();
      audio.onended = () => playChunk(i + 1);
      audio.onerror = () => fallback(i);
      audio.src = ttsAudioUrlSync({ text: chunks[i], lang }, getTtsManifest());
      const p = audio.play();
      if (p && typeof p.catch === "function") p.catch(() => fallback(i));
    };
    try {
      playChunk(0);
    } catch {
      fallback(0);
    }
  };

  const setLang = (lang: ExplainLang) => {
    if (!payload) return;
    const next = `#${encodeExplain(withExplainLang(payload, lang))}`;
    window.history.replaceState(null, "", next);
    window.dispatchEvent(new HashChangeEvent("hashchange"));
  };

  if (!payload || !composed) {
    const hi = explainUi("hi");
    const en = explainUi("en");
    return (
      <main className="mx-auto w-full max-w-xl px-4 py-8 text-xl leading-relaxed">
        <div className="rounded-2xl border-2 border-line bg-surface p-6">
          <h1 lang="hi" className="font-deva text-2xl font-bold">
            {hi.emptyTitle}
          </h1>
          <p lang="hi" className="mt-2 font-deva">
            {hi.emptyBody}
          </p>
          <h2 lang="en" className="mt-6 text-2xl font-bold">
            {en.emptyTitle}
          </h2>
          <p lang="en" className="mt-2">
            {en.emptyBody}
          </p>
        </div>
      </main>
    );
  }

  const { ui } = composed;
  const font = fontFor(payload.lang);

  return (
    <main
      lang={payload.lang}
      className={`mx-auto w-full max-w-xl px-4 pt-5 pb-10 text-xl leading-relaxed text-ink ${font}`}
    >
      <nav aria-label="Language" className="flex flex-wrap gap-2">
        {EXPLAIN_LANGS.map((l) => {
          const active = l === payload.lang;
          return (
            <button
              key={l}
              type="button"
              onClick={() => setLang(l)}
              aria-pressed={active}
              lang={l}
              className={`min-h-12 min-w-20 flex-1 rounded-full border-2 px-4 text-xl font-semibold ${fontFor(l)} ${
                active
                  ? "border-teal-700 bg-teal-700 text-white"
                  : "border-line bg-surface text-ink hover:bg-teal-50"
              }`}
            >
              {explainUi(l).langNative}
            </button>
          );
        })}
      </nav>

      <h1 className="mt-5 text-3xl leading-snug font-bold">{composed.title}</h1>

      <button
        type="button"
        onClick={listen}
        aria-live="polite"
        className={`mt-4 flex min-h-16 w-full items-center justify-center gap-3 rounded-2xl text-2xl font-bold text-white shadow-sm ${
          playing ? "bg-ink" : "bg-teal-700 hover:bg-teal-800"
        }`}
      >
        <span aria-hidden="true">{playing ? "⏹" : "🔊"}</span>
        {playing ? ui.stop : ui.listen}
      </button>

      {composed.meds.length > 0 && (
        <section aria-labelledby="meds-h" className="mt-7">
          <h2 id="meds-h" className="text-2xl font-bold">
            {ui.yourMedicines}
          </h2>
          <ul className="mt-3 space-y-4">
            {composed.meds.map((m, i) => (
              <li key={i} className="rounded-2xl border-2 border-line bg-surface p-5 shadow-sm">
                <p lang="en" className="font-sans text-2xl leading-snug font-bold break-words">
                  {i + 1}. {m.name}
                </p>
                <p className="mt-1 font-semibold text-teal-800">{m.purpose}</p>
                <div className="mt-4 rounded-xl bg-teal-50 p-4">
                  <p className="font-semibold text-muted">{ui.whenToTake}</p>
                  <p className="text-2xl leading-snug font-bold">{m.schedule || "—"}</p>
                  {m.days && (
                    <>
                      <p className="mt-3 font-semibold text-muted">{ui.howLong}</p>
                      <p className="text-2xl leading-snug font-bold">{m.days}</p>
                    </>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section
        aria-labelledby="danger-h"
        className="mt-7 rounded-2xl border-2 border-danger-600 bg-danger-50 p-5"
      >
        <h2 id="danger-h" className="text-2xl leading-snug font-bold text-danger-700">
          <span aria-hidden="true">⚠ </span>
          {composed.dangerTitle}
        </h2>
        <ul className="mt-3 space-y-3">
          {composed.dangerSigns.map((s, i) => (
            <li key={i} className="flex gap-3 font-medium">
              <span
                aria-hidden="true"
                className="mt-2 h-3 w-3 shrink-0 rounded-full bg-danger-600"
              />
              <span>{s}</span>
            </li>
          ))}
        </ul>
      </section>

      <p className="mt-6 text-muted">{ui.disclaimer}</p>
    </main>
  );
}
