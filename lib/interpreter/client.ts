import type { LangCode } from "@/lib/clinical/types";

const TIMEOUT_MS = 6000;

/** Client side of /api/translate. Resolves null on ANY failure; the interpreter then does nothing. */
export async function translateText(
  text: string,
  from: LangCode,
  to: LangCode,
  signal?: AbortSignal,
): Promise<string | null> {
  const timeout = AbortSignal.timeout(TIMEOUT_MS);
  try {
    const res = await fetch("/api/translate", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ text: text.trim().slice(0, 400), from, to }),
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    });
    if (!res.ok) return null;
    const json = (await res.json()) as { text?: unknown };
    return typeof json.text === "string" && json.text.trim() ? json.text : null;
  } catch {
    // oxlint-disable-next-line no-console -- debug-level only
    console.debug("[interpreter] translate unavailable");
    return null;
  }
}

/** Fire-and-forget warm-up of /api/translate (no translation, no Gemini call). */
export function warmTranslate(): void {
  if (typeof fetch !== "function") return;
  fetch("/api/translate", { method: "GET", cache: "no-store" }).catch(() => {});
}
