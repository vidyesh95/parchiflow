/**
 * Pre-render TTS_PHRASES with Gnani into public/audio/<key>.mp3 + manifest.json.
 * Run: pnpm tts:prewarm   (node strips the TS types; no extra runner needed)
 * Skips phrases whose file already exists. Exits non-zero only when GNANI_API_KEY is missing.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
// @ts-ignore TS5097: plain node needs the explicit .ts extension
import { TTS_PHRASES } from "../data/tts-phrases.ts";
// @ts-ignore TS5097
import { gnaniAvailable, gnaniSynthesize } from "../lib/audio/gnani.ts";
// @ts-ignore TS5097
import { DEFAULT_TTS_VOICE, normalizeTtsText, ttsCacheKey } from "../lib/audio/tts-key.ts";

const SPACING_MS = 1200;
const root = resolve(import.meta.dirname, "..");
const outDir = resolve(root, "public/audio");
const manifestPath = resolve(outDir, "manifest.json");

for (const f of [".env.local", ".env"]) {
  try {
    process.loadEnvFile(resolve(root, f)); // never overrides vars already set; prints nothing
  } catch {
    /* file absent */
  }
}

if (!gnaniAvailable()) {
  console.error("GNANI_API_KEY is not set (checked process env, .env.local, .env).");
  process.exit(1);
}

mkdirSync(outDir, { recursive: true });
let manifest: Record<string, { lang: string; voice: string; text: string }> = {};
try {
  manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
} catch {
  /* first run */
}

const save = () => {
  const sorted = Object.fromEntries(Object.entries(manifest).sort(([a], [b]) => a.localeCompare(b)));
  writeFileSync(manifestPath, JSON.stringify(sorted, null, 2) + "\n");
};

let made = 0;
let skipped = 0;
let failed = 0;
for (const phrase of TTS_PHRASES as { text: string; lang: string; voice?: string }[]) {
  const text = normalizeTtsText(phrase.text);
  const voice = phrase.voice || DEFAULT_TTS_VOICE;
  const key = ttsCacheKey({ text, lang: phrase.lang, voice });
  const file = resolve(outDir, `${key}.mp3`);
  if (existsSync(file)) {
    manifest[key] ??= { lang: phrase.lang, voice, text };
    skipped++;
    continue;
  }
  try {
    const audio = await gnaniSynthesize({ text, lang: phrase.lang, voice });
    writeFileSync(file, Buffer.from(audio));
    manifest[key] = { lang: phrase.lang, voice, text };
    made++;
    console.log(`ok   ${key} ${phrase.lang} (${audio.byteLength} B)`);
  } catch (err) {
    failed++;
    console.warn(`FAIL ${key} ${phrase.lang}: ${err instanceof Error ? err.message : "error"}`);
  }
  await new Promise((r) => setTimeout(r, SPACING_MS));
}
save();
console.log(`prewarm: ${made} generated, ${skipped} skipped, ${failed} failed`);
