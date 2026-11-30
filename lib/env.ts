export type Engine = "gemini" | "local";

export type GeminiConfig =
  | { available: true; apiKey: string; model: string }
  | { available: false };

const PLACEHOLDER_KEY_PATTERNS = [
  /^your[-_]/i,
  /^replace[-_]/i,
  /placeholder/i,
  /changeme/i,
  /^sk-xxxx/i,
  /^<.+>$/,
];

const DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite";

function readTrimmedEnv(name: string): string {
  return (process.env[name] ?? "").trim();
}

/**
 * Treat empty strings and `.env.example` placeholder values as unset so the app
 * falls back cleanly even if someone copies `.env.example` directly to `.env`.
 */
export function isConfiguredKey(value: string | undefined): value is string {
  const trimmed = (value ?? "").trim();
  if (!trimmed) {
    return false;
  }

  return !PLACEHOLDER_KEY_PATTERNS.some((pattern) => pattern.test(trimmed));
}

/**
 * Returns the configured application display name without requiring `.env`.
 */
export function getAppName(): string {
  return readTrimmedEnv("NEXT_PUBLIC_APP_NAME") || "ParchiFlow";
}

/**
 * Resolves server-side Gemini configuration. Returns `{ available: false }`
 * instead of throwing when no usable API key is set.
 */
export function getGeminiConfig(): GeminiConfig {
  const apiKey = readTrimmedEnv("GEMINI_API_KEY");
  if (!isConfiguredKey(apiKey)) {
    return { available: false };
  }

  return {
    available: true,
    apiKey,
    model: readTrimmedEnv("GEMINI_MODEL") || DEFAULT_GEMINI_MODEL,
  };
}

const DEFAULT_GEMINI_TTS_MODEL = "gemini-3.8-flash-lite-tts";
const DEFAULT_GEMINI_TTS_VOICE = "Kore";

/** Optional overrides for Gemini text-to-speech (model and prebuilt voice name). */
export function getGeminiTtsConfig(): { model: string; voice: string } {
  return {
    model: readTrimmedEnv("GEMINI_TTS_MODEL") || DEFAULT_GEMINI_TTS_MODEL,
    voice: readTrimmedEnv("GEMINI_TTS_VOICE") || DEFAULT_GEMINI_TTS_VOICE,
  };
}

/**
 * Which AI engine is active: "gemini" when a key is configured, otherwise "local".
 */
export function getEngine(): Engine {
  return getGeminiConfig().available ? "gemini" : "local";
}
