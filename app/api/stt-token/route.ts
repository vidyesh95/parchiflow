import { DRUGS } from "@/lib/clinical/drug-matcher";
import { getGeminiConfig } from "@/lib/env";
import { checkRateLimit, getClientIp } from "@/lib/llm/rate-limit";

const STT_MODEL = "gemini-transcribe-live-1";
const TOKEN_URL = "https://generativelanguage.googleapis.com/v1beta/auth_tokens";
const TIMEOUT_MS = 5000;
const MAX_VOCAB = 120;
const EXPIRE_MS = 30 * 60_000;
const NEW_SESSION_MS = 60_000;

// Rx shorthand and command words first: they bias English dictation towards Latin script after
// Marathi or Hindi speech (Gemini otherwise writes "Tab" as "टॅब", and hears it as "Tap").
const EXTRA_TERMS = [
  "Tab",
  "Tablet",
  "Cap",
  "Capsule",
  "Syrup",
  "Diagnosis",
  "Prescription",
  "Parchi",
  "CBC",
  "NS1",
  "Dolo 650",
  "Pan-D",
  "Azithral",
  "TDS",
  "BD",
  "OD",
  "SOS",
  "HS",
];

function titleCase(s: string): string {
  return s ? s[0].toUpperCase() + s.slice(1) : s;
}

function buildVocabulary(): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  const add = (raw: string | undefined) => {
    const term = (raw ?? "").trim();
    const key = term.toLowerCase();
    if (!term || seen.has(key)) return;
    seen.add(key);
    out.push(term);
  };
  for (const t of EXTRA_TERMS) add(t);
  for (const d of DRUGS) add(d.brand);
  for (const d of DRUGS) add(titleCase(d.molecule));
  return out.slice(0, MAX_VOCAB);
}

const VOCABULARY = buildVocabulary();

export interface SttSetup {
  model: string;
  generationConfig: { responseModalities: string[] };
  inputAudioTranscription: { languageCodes: string[]; customVocabulary: string[]; mode: string };
}

export type SttTokenResponse =
  | { ok: true; token: string; model: string; setup: SttSetup; expiresAt: number }
  | { ok: false; reason: "unavailable" | "rate_limited" };

const SETUP: SttSetup = {
  model: `models/${STT_MODEL}`,
  generationConfig: { responseModalities: ["TEXT"] },
  inputAudioTranscription: { languageCodes: [], customVocabulary: VOCABULARY, mode: "VERBATIM" },
};

function respond(body: SttTokenResponse): Response {
  // Always 200: a failed token just means the app stays on Chrome speech.
  return Response.json(body, { status: 200, headers: { "cache-control": "no-store" } });
}

export async function POST(request: Request): Promise<Response> {
  const cfg = getGeminiConfig();
  if (!cfg.available || (process.env.GEMINI_STT ?? "").trim().toLowerCase() === "off") {
    return respond({ ok: false, reason: "unavailable" });
  }

  const now = Date.now();
  if (!checkRateLimit(getClientIp(request.headers), now)) {
    return respond({ ok: false, reason: "rate_limited" });
  }

  const newSessionExpireTime = now + NEW_SESSION_MS;
  try {
    const res = await fetch(TOKEN_URL, {
      method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": cfg.apiKey },
      body: JSON.stringify({
        uses: 1,
        expireTime: new Date(now + EXPIRE_MS).toISOString(),
        newSessionExpireTime: new Date(newSessionExpireTime).toISOString(),
        bidiGenerateContentSetup: SETUP,
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) {
      // oxlint-disable-next-line no-console -- server-side diagnostic, status only
      console.warn("[stt-token] token request failed with status", res.status);
      return respond({ ok: false, reason: "unavailable" });
    }
    const data = (await res.json()) as { name?: unknown };
    if (typeof data.name !== "string" || !data.name) {
      return respond({ ok: false, reason: "unavailable" });
    }
    return respond({
      ok: true,
      token: data.name,
      model: STT_MODEL,
      setup: SETUP,
      expiresAt: newSessionExpireTime,
    });
  } catch {
    // oxlint-disable-next-line no-console -- server-side diagnostic, no provider detail
    console.warn("[stt-token] token request errored");
    return respond({ ok: false, reason: "unavailable" });
  }
}
