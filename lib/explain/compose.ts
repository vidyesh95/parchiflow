import explainData from "@/data/explain.json";
import regionalData from "@/data/regional.json";
import { EXPLAIN_LANG } from "@/lib/contracts";
import type { ExplainLang, ExplainPayload } from "@/lib/contracts";
import { getDrugById } from "@/lib/clinical/drug-matcher";
import type { LangCode, MealTiming, RegionalTemplate } from "@/lib/clinical/types";

/** Max characters per TTS request (prewarm script + /api/tts agree on this). */
export const MAX_SPOKEN_CHARS = 600;

interface LangPack {
  ui: Record<string, string>;
  purpose: Record<string, string>;
  protocolTitle: Record<string, string>;
  signs: Record<string, string>;
}
interface ExplainData {
  categoryGroup: Record<string, string>;
  protocolSigns: Record<string, string[]>;
  urgentProtocols: string[];
  genericSigns: string[];
}

const DATA = explainData as unknown as ExplainData & Record<ExplainLang, LangPack>;
const TEMPLATE = regionalData as unknown as RegionalTemplate;

const MEAL_FROM_CODE: Record<string, MealTiming> = {
  af: "after_food",
  bf: "before_food",
  es: "empty_stomach",
  an: "any",
};

export interface ComposedMed {
  name: string;
  /** Brand only, as spoken aloud. */
  spokenName: string;
  purpose: string;
  /** "Morning-afternoon-night, after food" */
  schedule: string;
  /** "for 5 days" or null (SOS / no duration). */
  days: string | null;
}

export interface ComposedExplain {
  lang: LangCode;
  explainLang: ExplainLang;
  title: string;
  meds: ComposedMed[];
  dangerTitle: string;
  dangerSigns: string[];
  urgent: boolean;
  /** Full narration (spokenChunks joined). Deterministic for a given payload. */
  spokenText: string;
  /** spokenText split at sentence boundaries; each chunk <= MAX_SPOKEN_CHARS. */
  spokenChunks: string[];
  ui: Record<string, string>;
}

/** UI strings for a language (used by the page for labels). */
export function explainUi(lang: ExplainLang): Record<string, string> {
  return DATA[lang].ui;
}

export function explainCaption(lang: ExplainLang): { en: string; native: string | null } {
  const ui = DATA[lang].ui;
  return {
    en: `Scan for instructions in ${ui.langName}`,
    native: lang === "en" ? null : ui.qrCaption,
  };
}

function pick(map: Partial<Record<LangCode, string>> | undefined, lang: LangCode): string {
  return map?.[lang] ?? map?.["en-IN"] ?? "";
}

function scheduleFor(freq: string, meal: string, lang: LangCode): string {
  const f = pick(TEMPLATE.frequency[freq as keyof RegionalTemplate["frequency"]], lang);
  const m = pick(TEMPLATE.meal[MEAL_FROM_CODE[meal] ?? "any"], lang);
  return [f, m].filter((s) => s.length > 0).join(", ");
}

/** Greedy sentence packing; any single sentence over the limit is split at word boundaries. */
export function chunkSpoken(sentences: string[], max: number = MAX_SPOKEN_CHARS): string[] {
  const pieces: string[] = [];
  for (const s of sentences) {
    let rest = s.trim();
    while (rest.length > max) {
      let cut = rest.lastIndexOf(" ", max);
      if (cut <= 0) cut = max;
      pieces.push(rest.slice(0, cut).trim());
      rest = rest.slice(cut).trim();
    }
    if (rest) pieces.push(rest);
  }
  const chunks: string[] = [];
  let cur = "";
  for (const p of pieces) {
    if (cur && cur.length + 1 + p.length > max) {
      chunks.push(cur);
      cur = p;
    } else {
      cur = cur ? `${cur} ${p}` : p;
    }
  }
  if (cur) chunks.push(cur);
  return chunks;
}

export function composeExplain(p: ExplainPayload): ComposedExplain {
  const lang = EXPLAIN_LANG[p.lang];
  const pack = DATA[p.lang];
  const ui = pack.ui;
  const stop = p.lang === "hi" ? "।" : ".";

  const meds: ComposedMed[] = [];
  for (const m of p.meds) {
    const drug = getDrugById(m.id);
    if (!drug) continue;
    const group = DATA.categoryGroup[drug.category] ?? "generic";
    const durationTpl = pick(TEMPLATE.duration, lang);
    meds.push({
      name: drug.generic ? `${drug.brand} (${drug.generic})` : drug.brand,
      spokenName: drug.brand,
      purpose: pack.purpose[group] ?? pack.purpose.generic,
      schedule: scheduleFor(m.freq, m.meal, lang),
      days: m.days && m.freq !== "SOS" ? durationTpl.replace("{n}", String(m.days)) : null,
    });
  }

  const signKeys = (p.protocolId && DATA.protocolSigns[p.protocolId]) || DATA.genericSigns;
  const dangerSigns = signKeys.map((k) => pack.signs[k]).filter((s): s is string => Boolean(s));
  const urgent = p.protocolId !== null && DATA.urgentProtocols.includes(p.protocolId);
  const dangerTitle = urgent ? ui.dangerTitleUrgent : ui.dangerTitle;
  const title = (p.protocolId && pack.protocolTitle[p.protocolId]) || ui.defaultTitle;

  const sentences: string[] = [`${title}${stop}`];
  if (meds.length > 0) sentences.push(`${ui.yourMedicines}${stop}`);
  for (const m of meds) {
    const when = [m.schedule, m.days].filter((s): s is string => Boolean(s)).join(", ");
    sentences.push(`${m.spokenName}: ${m.purpose}${stop}`);
    if (when) sentences.push(`${when}${stop}`);
  }
  sentences.push(`${dangerTitle}:`);
  dangerSigns.forEach((s, i) => sentences.push(`${s}${i === dangerSigns.length - 1 ? stop : ";"}`));

  const spokenChunks = chunkSpoken(sentences);
  return {
    lang,
    explainLang: p.lang,
    title,
    meds,
    dangerTitle,
    dangerSigns,
    urgent,
    spokenText: spokenChunks.join(" "),
    spokenChunks,
    ui,
  };
}
