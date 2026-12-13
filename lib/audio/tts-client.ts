/**
 * Browser helpers that turn a TtsRequest into a playable URL.
 *
 *   1. Prewarmed phrase (public/audio/manifest.json has its key) -> /audio/<key>.mp3 (static, no API).
 *   2. Otherwise -> /api/tts?t=..&l=..&v=.. (Gnani -> Gemini on the server, 204 => use speechSynthesis).
 *
 * iOS Safari only allows audio.src/play() synchronously inside the tap, so call
 * preloadTtsManifest() at page load and use ttsAudioUrlSync() in tap handlers.
 */
import type { TtsRequest } from "@/lib/contracts";
import { DEFAULT_TTS_VOICE, normalizeTtsText, ttsCacheKey } from "./tts-key";

export interface TtsManifestEntry {
  lang: string;
  voice: string;
  text: string;
}
export type TtsManifest = Record<string, TtsManifestEntry>;

const MANIFEST_URL = "/audio/manifest.json";

let manifest: TtsManifest | null = null;
let loading: Promise<TtsManifest> | null = null;

/** Fetches the manifest once. Never rejects: a 404 or bad JSON yields an empty manifest. */
export function preloadTtsManifest(): Promise<TtsManifest> {
  if (manifest) return Promise.resolve(manifest);
  if (!loading) {
    loading = fetch(MANIFEST_URL)
      .then(async (res) => {
        if (!res.ok) return {} as TtsManifest; // 404: nothing prewarmed
        const json: unknown = await res.json();
        return json && typeof json === "object" && !Array.isArray(json)
          ? (json as TtsManifest)
          : {};
      })
      .then((m) => (manifest = m))
      .catch(() => {
        loading = null; // network blip: allow a retry on the next call
        return {} as TtsManifest;
      });
  }
  return loading;
}

/** The loaded manifest, or null if preloadTtsManifest() has not completed yet. */
export function getTtsManifest(): TtsManifest | null {
  return manifest;
}

function apiUrl(req: TtsRequest, voice: string): string {
  const q = new URLSearchParams({ t: normalizeTtsText(req.text), l: req.lang });
  // With a role the server's cast picks the voice; `v` is only sent for legacy role-less calls.
  if (req.role) q.set("r", req.role);
  else q.set("v", voice);
  return `/api/tts?${q.toString()}`;
}

/** Synchronous variant for tap handlers. Pass `getTtsManifest()` (null => API URL). */
export function ttsAudioUrlSync(req: TtsRequest, m: TtsManifest | null = manifest): string {
  const voice = req.voice || DEFAULT_TTS_VOICE;
  const key = ttsCacheKey({ text: req.text, lang: req.lang, voice, role: req.role });
  return m && Object.hasOwn(m, key) ? `/audio/${key}.mp3` : apiUrl(req, voice);
}

export async function ttsAudioUrl(req: TtsRequest): Promise<string> {
  return ttsAudioUrlSync(req, await preloadTtsManifest());
}
