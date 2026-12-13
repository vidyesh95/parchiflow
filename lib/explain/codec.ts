import protocolsData from "@/data/protocols.json";
import { EXPLAIN_LANG } from "@/lib/contracts";
import type { ExplainLang, ExplainMealCode, ExplainMed, ExplainPayload } from "@/lib/contracts";
import { getDrugById } from "@/lib/clinical/drug-matcher";
import type {
  Differential,
  FrequencyCode,
  LangCode,
  MealTiming,
  PrescriptionRow,
} from "@/lib/clinical/types";

const PROTOCOLS = protocolsData as unknown as { id: string; name: string }[];
const PROTOCOL_IDS = new Set(PROTOCOLS.map((p) => p.id));

export const FREQS: readonly FrequencyCode[] = [
  "OD",
  "BD",
  "TDS",
  "QID",
  "HS",
  "SOS",
  "STAT",
  "WEEKLY",
];
export const MEAL_TO_CODE: Record<MealTiming, ExplainMealCode> = {
  after_food: "af",
  before_food: "bf",
  empty_stomach: "es",
  any: "an",
};
export const MEAL_CODES = new Set<string>(Object.values(MEAL_TO_CODE));
const MAX_MEDS = 12;

export const EXPLAIN_LANGS: readonly ExplainLang[] = [
  "hi",
  "mr",
  "en",
  "ta",
  "gu",
  "te",
  "kn",
  "ml",
];

export function isExplainLang(v: unknown): v is ExplainLang {
  return typeof v === "string" && Object.hasOwn(EXPLAIN_LANG, v);
}

export function explainLangFor(lang: LangCode): ExplainLang {
  return EXPLAIN_LANGS.find((l) => EXPLAIN_LANG[l] === lang) ?? "en";
}

/** Protocol id from a differential id / name, or from the free-text diagnosis. */
function matchProtocol(candidate: string | null | undefined): string | null {
  if (!candidate) return null;
  const c = candidate.trim().toLowerCase();
  if (!c) return null;
  const hit = PROTOCOLS.find((p) => p.id === c || p.name.toLowerCase() === c);
  if (hit) return hit.id;
  const loose = c.replace(/[^a-z0-9]+/g, "_");
  if (PROTOCOL_IDS.has(loose)) return loose;
  // "Dengue Fever (suspected)" etc.
  return PROTOCOLS.find((p) => c.includes(p.name.toLowerCase()))?.id ?? null;
}

export interface BuildExplainInput {
  rows: readonly PrescriptionRow[];
  diagnosis?: string | null;
  differentials?: readonly Pick<Differential, "id" | "name">[];
  patientLang: LangCode;
}

export function buildExplainPayload(input: BuildExplainInput): ExplainPayload {
  const top = input.differentials?.[0];
  const protocolId =
    matchProtocol(top?.id) ?? matchProtocol(top?.name) ?? matchProtocol(input.diagnosis);
  const meds: ExplainMed[] = [];
  for (const row of input.rows) {
    if (!row.drugId || !getDrugById(row.drugId)) continue;
    meds.push({
      id: row.drugId,
      freq: row.frequency,
      days: row.durationDays !== null && row.durationDays > 0 ? Math.round(row.durationDays) : null,
      meal: MEAL_TO_CODE[row.meal] ?? "an",
    });
  }
  return { protocolId, lang: explainLangFor(input.patientLang), meds };
}

/** Fragment text without the leading '#'. ASCII only. */
export function encodeExplain(p: ExplainPayload): string {
  const parts: string[] = [];
  if (p.protocolId) parts.push(`p=${p.protocolId}`);
  parts.push(`l=${p.lang}`);
  if (p.meds.length > 0) {
    const m = p.meds
      .map((x) => `${x.id}:${x.freq.toLowerCase()}:${x.days ?? ""}:${x.meal}`)
      .join(",");
    parts.push(`m=${m}`);
  }
  return parts.join("&");
}

function decodeMed(raw: string): ExplainMed | null {
  const f = raw.split(":");
  if (f.length !== 4) return null;
  const [id, freqRaw, daysRaw, meal] = f;
  if (!getDrugById(id)) return null;
  const freq = FREQS.find((x) => x.toLowerCase() === freqRaw.toLowerCase());
  if (!freq || !MEAL_CODES.has(meal)) return null;
  let days: number | null = null;
  if (daysRaw !== "") {
    if (!/^\d{1,3}$/.test(daysRaw)) return null;
    days = Number(daysRaw);
    if (days <= 0) days = null;
  }
  return { id, freq, days, meal: meal as ExplainMealCode };
}

/** Strict, never throws. Returns null when the language is missing/invalid (i.e. not our fragment). */
export function decodeExplain(input: string | null | undefined): ExplainPayload | null {
  try {
    if (typeof input !== "string") return null;
    const s = input.replace(/^#/, "").trim();
    if (s.length === 0 || s.length > 600) return null;
    const params = new Map<string, string>();
    for (const part of s.split("&")) {
      const eq = part.indexOf("=");
      if (eq > 0) params.set(part.slice(0, eq), part.slice(eq + 1));
    }
    const lang = params.get("l");
    if (!isExplainLang(lang)) return null;
    const p = params.get("p");
    const protocolId = p && PROTOCOL_IDS.has(p) ? p : null;
    const meds: ExplainMed[] = [];
    for (const raw of (params.get("m") ?? "").split(",").slice(0, MAX_MEDS)) {
      const med = decodeMed(raw);
      if (med) meds.push(med);
    }
    return { protocolId, lang, meds };
  } catch {
    return null;
  }
}

/** Same payload, different language (used by the language chips). */
export function withExplainLang(p: ExplainPayload, lang: ExplainLang): ExplainPayload {
  return { ...p, lang };
}
