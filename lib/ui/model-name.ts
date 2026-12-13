/**
 * Friendly label for a Gemini model id: "gemini-3.5-flash-lite" → "Gemini 3.5 Flash-Lite".
 * Falls back to "Gemini" for anything that is not a recognisable gemini-* id.
 */
export function friendlyModelName(id: string | null | undefined): string {
  const raw = (id ?? "")
    .trim()
    .toLowerCase()
    .replace(/^models\//, "");
  if (!raw.startsWith("gemini")) return "Gemini";
  const parts = raw.split("-").slice(1).filter(Boolean);
  if (parts.length === 0) return "Gemini";
  const out: string[] = [];
  for (const p of parts) {
    if (/^\d+(\.\d+)*$/.test(p)) out.push(p);
    else if (/^[a-z]+$/.test(p)) {
      const cap = p[0].toUpperCase() + p.slice(1);
      // Join qualifier words to the previous tier: flash-lite → Flash-Lite.
      const prev = out[out.length - 1];
      if (prev && /^[A-Za-z]/.test(prev) && p === "lite") out[out.length - 1] = `${prev}-${cap}`;
      else out.push(cap);
    } else out.push(p);
  }
  return `Gemini ${out.join(" ")}`;
}
