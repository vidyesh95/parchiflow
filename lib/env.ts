export type AiProviderId = "openai" | "gemini";
export type AiProviderChoice = "auto" | AiProviderId;

export interface AiProviderStatus {
  configured: boolean;
  activeProvider: AiProviderId | "none";
  requestedProvider: AiProviderChoice;
  providers: Record<AiProviderId, boolean>;
  statusLabel: string;
  message: string;
}

export type AiCredentialsResult =
  | { available: true; provider: AiProviderId; apiKey: string }
  | { available: false; provider: "none"; message: string };

const PLACEHOLDER_KEY_PATTERNS = [
  /^your[-_]/i,
  /^replace[-_]/i,
  /placeholder/i,
  /changeme/i,
  /^sk-xxxx/i,
  /^<.+>$/,
];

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

function parseProviderChoice(raw: string): AiProviderChoice {
  const normalized = raw.toLowerCase();
  if (normalized === "openai" || normalized === "gemini") {
    return normalized;
  }

  return "auto";
}

function resolveProviderKey(provider: AiProviderId): string | undefined {
  const envVar = provider === "openai" ? "OPENAI_API_KEY" : "GEMINI_API_KEY";
  const value = readTrimmedEnv(envVar);
  return isConfiguredKey(value) ? value : undefined;
}

/**
 * Returns the configured application display name without requiring `.env`.
 */
export function getAppName(): string {
  return readTrimmedEnv("NEXT_PUBLIC_APP_NAME") || "ParchiFlow";
}

/**
 * Inspects optional OpenAI/Gemini configuration without exposing secret values.
 */
export function getAiProviderStatus(): AiProviderStatus {
  const requestedProvider = parseProviderChoice(readTrimmedEnv("AI_PROVIDER"));
  const openaiKey = resolveProviderKey("openai");
  const geminiKey = resolveProviderKey("gemini");
  const providers: Record<AiProviderId, boolean> = {
    openai: Boolean(openaiKey),
    gemini: Boolean(geminiKey),
  };

  let activeProvider: AiProviderId | "none" = "none";
  if (requestedProvider === "auto") {
    if (providers.openai) {
      activeProvider = "openai";
    } else if (providers.gemini) {
      activeProvider = "gemini";
    }
  } else if (providers[requestedProvider]) {
    activeProvider = requestedProvider;
  }

  if (activeProvider !== "none") {
    const label = activeProvider === "openai" ? "OpenAI" : "Gemini";
    return {
      configured: true,
      activeProvider,
      requestedProvider,
      providers,
      statusLabel: "Ready",
      message: `AI features enabled via ${label}.`,
    };
  }

  const missingTarget =
    requestedProvider === "openai"
      ? "OpenAI API key not set"
      : requestedProvider === "gemini"
        ? "Gemini API key not set"
        : "API key not set";

  return {
    configured: false,
    activeProvider: "none",
    requestedProvider,
    providers,
    statusLabel: "Key not set",
    message: `${missingTarget} — AI features are unavailable and running in fallback mode.`,
  };
}

/**
 * Resolves server-side AI credentials if configured, returning a non-throwing
 * fallback object when no API key is set.
 */
export function getAiCredentials(): AiCredentialsResult {
  const status = getAiProviderStatus();
  if (!status.configured || status.activeProvider === "none") {
    return {
      available: false,
      provider: "none",
      message: status.message,
    };
  }

  const apiKey = resolveProviderKey(status.activeProvider);
  if (!apiKey) {
    return {
      available: false,
      provider: "none",
      message: status.message,
    };
  }

  return {
    available: true,
    provider: status.activeProvider,
    apiKey,
  };
}
