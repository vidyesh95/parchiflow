/**
 * Pre-render every phrase the stage demo speaks into public/audio/<key>.mp3 + manifest.json.
 *
 *   pnpm tts:prewarm        generate missing files (resumable; existing files cost nothing)
 *   pnpm tts:prewarm:dry    no API calls: table of phrases, what exists, calls still needed
 *   pnpm tts:prune          remove manifest entries + mp3s not in the current phrase list
 *                           (refuses unless every current phrase already has a file)
 *
 * Phrase list = TTS_PHRASES + simulatorPhrases() (data/tts-phrases.ts), deduped by cache key.
 * Role phrases use the cast in data/voices.ts: Gnani -> that voice (+speed), Gemini -> that voice
 * with the style prefix, PCM -> MP3 through ffmpeg. NO cross-provider fallback: the cast must stay
 * consistent, so a failure is logged and skipped. Role-less phrases use the legacy Gnani Shivani path.
 * Never prints keys or provider response bodies. Exits 1 if any phrase failed or is missing.
 */
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { resolve } from "node:path";
// @ts-ignore TS5097: plain node needs the explicit .ts extension
import { TTS_PHRASES, simulatorPhrases } from "../data/tts-phrases.ts";
// @ts-ignore TS5097
import { VOICE_CAST, castVoiceFor } from "../data/voices.ts";
// @ts-ignore TS5097
import { DEFAULT_TTS_VOICE, normalizeTtsText, ttsCacheKey } from "../lib/audio/tts-key.ts";
// @ts-ignore TS5097
import {
  ffmpegAvailable,
  geminiModelFollowsStyle,
  gnaniCall,
  geminiPcmCall,
  pcmTooLong,
  pcmToMp3,
  readKey,
} from "./lib/tts-providers.ts";

const GNANI_GAP_MS = 1200;
const GEMINI_GAP_MS = 35_000; // free tier allows only a few TTS requests a minute
const DRY = process.argv.includes("--dry-run");
const PRUNE = process.argv.includes("--prune");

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

type Provider = "gnani" | "gemini";
interface Job {
  key: string;
  text: string;
  lang: string;
  role?: string;
  provider: Provider;
  voice: string;
  speed?: number;
  style?: string;
  file: string;
  exists: boolean;
}
interface Entry {
  lang: string;
  text: string;
  role?: string;
  provider: Provider;
  voice: string;
}

const entryOf = (j: Job): Entry => ({
  lang: j.lang,
  text: j.text,
  ...(j.role ? { role: j.role } : {}),
  provider: j.provider,
  voice: j.voice,
});

// ---- build the phrase list -------------------------------------------------------------------
const jobs = new Map<string, Job>();
for (const p of [...(TTS_PHRASES as any[]), ...(simulatorPhrases() as any[])] as {
  text: string;
  lang: string;
  role?: string;
  voice?: string;
}[]) {
  const text = normalizeTtsText(p.text);
  const key = ttsCacheKey({ text, lang: p.lang, role: p.role, voice: p.voice });
  if (jobs.has(key)) continue;
  const file = resolve(outDir, `${key}.mp3`);
  let job: Job;
  if (p.role) {
    const cast = (VOICE_CAST as Record<string, any>)[p.role];
    if (!cast) throw new Error(`unknown voice role "${p.role}"`);
    job = {
      key,
      text,
      lang: p.lang,
      role: p.role,
      provider: cast.provider,
      voice: castVoiceFor(p.role as any, p.lang),
      speed: cast.speed,
      style: cast.style,
      file,
      exists: false,
    };
  } else {
    job = {
      key,
      text,
      lang: p.lang,
      provider: "gnani",
      voice: p.voice || DEFAULT_TTS_VOICE,
      file,
      exists: false,
    };
  }
  job.exists = existsSync(file);
  jobs.set(key, job);
}
const all = [...jobs.values()];
const missing = all.filter((j) => !j.exists);

let manifest: Record<string, Entry> = {};
try {
  manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
} catch {
  /* first run */
}
const save = () => {
  mkdirSync(outDir, { recursive: true });
  const sorted = Object.fromEntries(
    Object.entries(manifest).sort(([a], [b]) => a.localeCompare(b)),
  );
  writeFileSync(manifestPath, JSON.stringify(sorted, null, 2) + "\n");
};
const trunc = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1) + "…" : s);
const target = (j: Job) => `${j.provider}/${j.voice}`;

// ---- --dry-run ---------------------------------------------------------------------------------
if (DRY) {
  console.log("key              | role      | provider/voice  | exists | text");
  for (const j of all) {
    console.log(
      `${j.key} | ${(j.role ?? "-").padEnd(9)} | ${target(j).padEnd(15)} | ${j.exists ? "yes   " : "no    "} | ${trunc(j.text, 50)}`,
    );
  }
  console.log(
    `\nphrases: ${all.length} | already present: ${all.length - missing.length} | ` +
      `Gnani calls needed: ${missing.filter((j) => j.provider === "gnani").length} | ` +
      `Gemini calls needed: ${missing.filter((j) => j.provider === "gemini").length}`,
  );
  process.exit(0);
}

// ---- --prune -----------------------------------------------------------------------------------
if (PRUNE) {
  if (missing.length > 0) {
    console.error(
      `prune refused: ${missing.length} current phrase(s) have no file yet. Run pnpm tts:prewarm first.`,
    );
    for (const j of missing)
      console.error(`  missing ${j.key} ${j.role ?? "-"} ${target(j)} ${trunc(j.text, 60)}`);
    process.exit(1);
  }
  const keep = new Set(all.map((j) => j.key));
  for (const j of all) manifest[j.key] = entryOf(j);
  let removed = 0;
  for (const key of Object.keys(manifest)) {
    if (keep.has(key)) continue;
    console.log(`prune manifest ${key} ${trunc(manifest[key]?.text ?? "", 50)}`);
    delete manifest[key];
    removed++;
  }
  for (const f of readdirSync(outDir)) {
    if (!f.endsWith(".mp3") || keep.has(f.slice(0, -4))) continue;
    console.log(`prune file     ${f}`);
    unlinkSync(resolve(outDir, f));
    removed++;
  }
  save();
  console.log(`prune: removed ${removed} item(s), ${keep.size} phrases kept`);
  process.exit(0);
}

// ---- generate ----------------------------------------------------------------------------------
mkdirSync(outDir, { recursive: true });
for (const j of all) {
  if (j.exists) manifest[j.key] = { ...manifest[j.key], ...entryOf(j) }; // merge: never drop entries
}
save();

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const counts = { made: 0, failed: 0 };
let gnaniStopped = false;
let geminiStopped = false;
const lastStart: Record<Provider, number> = { gnani: -Infinity, gemini: -Infinity };

function fail(j: Job, status: string) {
  counts.failed++;
  console.warn(`FAILED ${j.role ?? "-"} ${target(j)} ${status}`);
}

async function lane(provider: Provider, list: Job[]) {
  const gap = provider === "gnani" ? GNANI_GAP_MS : GEMINI_GAP_MS;
  for (const j of list) {
    if ((provider === "gnani" && gnaniStopped) || (provider === "gemini" && geminiStopped)) {
      fail(j, "skipped, provider stopped after 429");
      continue;
    }
    const wait = lastStart[provider] + gap - Date.now();
    if (wait > 0) await sleep(wait);
    lastStart[provider] = Date.now();

    let audio: Buffer | null = null;
    if (provider === "gnani") {
      const r = await gnaniCall({ text: j.text, lang: j.lang, voice: j.voice, speed: j.speed });
      if (!r.ok) {
        if (r.rateLimited) gnaniStopped = true;
        fail(j, r.status);
        continue;
      }
      audio = r.audio;
    } else {
      let r = await geminiPcmCall({
        prompt: j.style && geminiModelFollowsStyle() ? `${j.style} ${j.text}` : j.text,
        voice: j.voice,
      });
      // Free-tier 429s are usually per-minute: wait the window out and retry before giving up.
      for (let retry = 0; !r.ok && r.rateLimited && retry < 2; retry++) {
        console.warn(
          `429    ${j.role ?? "-"} ${target(j)} waiting 65 s before retry ${retry + 1}/2`,
        );
        await sleep(65_000);
        lastStart.gemini = Date.now();
        r = await geminiPcmCall({
          prompt: j.style && geminiModelFollowsStyle() ? `${j.style} ${j.text}` : j.text,
          voice: j.voice,
        });
      }
      if (!r.ok) {
        if (r.rateLimited) geminiStopped = true;
        fail(j, r.status);
        continue;
      }
      if (pcmTooLong(r.audio, r.sampleRate ?? 24000, j.text)) {
        fail(j, "audio far too long for the text (style instruction read aloud?), not saved");
        continue;
      }
      audio = pcmToMp3(r.audio, r.sampleRate ?? 24000);
      if (!audio) {
        fail(j, "ffmpeg conversion failed");
        continue;
      }
    }
    const tmp = `${j.file}.part`;
    writeFileSync(tmp, audio);
    renameSync(tmp, j.file);
    manifest[j.key] = entryOf(j);
    save();
    counts.made++;
    console.log(`ok     ${j.role ?? "-"} ${target(j)} ${j.key} (${audio.byteLength} B)`);
  }
}

const gnaniJobs = missing.filter((j) => j.provider === "gnani");
// Free-tier Gemini can 429 mid-run: render what the stage demos actually speak first, and leave the
// lines they never reach (reminders, review, start, English commit) for last.
const LOW_PRIORITY = /still on hold|ready for your review|^Listening, doctor|ready in English/;
const geminiJobs = missing
  .filter((j) => j.provider === "gemini")
  .sort((a, b) => Number(LOW_PRIORITY.test(a.text)) - Number(LOW_PRIORITY.test(b.text)));
if (gnaniJobs.length && !readKey("GNANI_API_KEY"))
  console.warn("GNANI_API_KEY is not set (process env, .env.local, .env).");
if (geminiJobs.length && !readKey("GEMINI_API_KEY"))
  console.warn("GEMINI_API_KEY is not set (process env, .env.local, .env).");
if (geminiJobs.length && !ffmpegAvailable()) {
  console.error("ffmpeg not found on PATH; needed to convert Gemini PCM to MP3.");
  process.exit(1);
}

console.log(
  `prewarm: ${all.length} phrases, ${all.length - missing.length} present, Gnani ${gnaniJobs.length} + Gemini ${geminiJobs.length} to generate`,
);
await Promise.all([lane("gnani", gnaniJobs), lane("gemini", geminiJobs)]);
save();
console.log(
  `prewarm: ${counts.made} generated, ${all.length - missing.length} already present, ${counts.failed} failed`,
);
process.exit(counts.failed > 0 ? 1 : 0);
