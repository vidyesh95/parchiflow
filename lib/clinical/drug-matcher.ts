import drugsData from "@/data/drugs.json";
import { isNumberToken, normalize, tokenize } from "./normalize";
import type { DrugForm, DrugRecord } from "./types";

export const DRUGS = drugsData as unknown as DrugRecord[];

export type MatchedBy = "brand" | "generic" | "alias" | "fuzzy" | "none";

export interface DrugMatch {
  drug: DrugRecord | null;
  confidence: number;
  candidates: { drug: DrugRecord; score: number }[];
  /** How the top drug was matched; "generic" means the doctor said a molecule name. */
  matchedBy: MatchedBy;
  /** Spoken name with form words, strength and units removed (normalized). */
  spokenName: string;
  /** Strength number the doctor spoke, if any. */
  spokenStrength: number | null;
}

export function getDrugById(id: string | null | undefined): DrugRecord | undefined {
  if (!id) return undefined;
  return DRUGS.find((d) => d.id === id);
}

export function representativeForMolecule(
  molecule: string,
  strengthMg?: number | null,
): DrugRecord | undefined {
  const same = DRUGS.filter((d) => d.molecule === molecule);
  if (same.length === 0) return undefined;
  const single = same.filter((d) => !d.generic.includes("+"));
  const pool = single.length > 0 ? single : same;
  if (strengthMg !== null && strengthMg !== undefined) {
    const exact = pool.find((d) => d.strengthMg === strengthMg);
    if (exact) return exact;
  }
  return pool[0];
}

const FORM_WORDS = new Set([
  "tab",
  "tabs",
  "tablet",
  "tablets",
  "cap",
  "caps",
  "capsule",
  "capsules",
  "syp",
  "syrup",
  "goli",
  "inj",
  "injection",
  "inhaler",
  "drops",
  "sachet",
  "cream",
  "add",
  "टैब",
  "टैबलेट",
  "कैप",
  "कैप्सूल",
  "सिरप",
  "गोली",
]);
const UNIT_TOKENS = new Set(["mg", "mcg", "gm", "ml", "मिग्रा"]);
const STOP_TOKENS = new Set([
  "od",
  "bd",
  "tds",
  "qid",
  "hs",
  "sos",
  "stat",
  "for",
  "daily",
  "once",
  "twice",
  "thrice",
  "bid",
  "tid",
  "prn",
  "x",
]);

/** Splits dictated drug text into a name part and a strength number. */
export function extractNameAndStrength(spoken: string): { name: string; strength: number | null } {
  const tokens = tokenize(normalize(spoken))
    // "dolo650" -> "dolo 650"
    .flatMap((t) => t.replace(/([a-z])(\d)/g, "$1 $2").split(" "))
    .filter((t) => !FORM_WORDS.has(t));
  const nameTokens: string[] = [];
  let strength: number | null = null;
  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i] ?? "";
    if (isNumberToken(tok)) {
      if (strength === null) strength = Number(tok);
      continue;
    }
    if (UNIT_TOKENS.has(tok)) continue;
    if (STOP_TOKENS.has(tok)) break;
    if (strength !== null) break; // name ends at the first number
    nameTokens.push(tok);
  }
  return { name: nameTokens.join(" "), strength };
}

/* ------------------------------------------------------------------ */

function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (a.length === 0) return b.length;
  if (b.length === 0) return a.length;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      const cost = a.charAt(i - 1) === b.charAt(j - 1) ? 0 : 1;
      cur[j] = Math.min((cur[j - 1] ?? 0) + 1, (prev[j] ?? 0) + 1, (prev[j - 1] ?? 0) + cost);
    }
    prev = cur;
  }
  return prev[b.length] ?? Math.max(a.length, b.length);
}

function levRatio(a: string, b: string): number {
  const max = Math.max(a.length, b.length);
  return max === 0 ? 1 : 1 - levenshtein(a, b) / max;
}

/** Consonant-skeleton phonetic key ("dolo" and "dollo" share one). */
export function phoneticKey(s: string): string {
  const compact = s.replace(/\s+/g, "");
  if (!/^[a-z]+$/.test(compact)) return "";
  const mapped = compact
    .replace(/ph/g, "f")
    .replace(/th/g, "t")
    .replace(/dh/g, "d")
    .replace(/bh/g, "b")
    .replace(/ck|q|c(?=[aouklr])/g, "k")
    .replace(/c/g, "s")
    .replace(/z/g, "s")
    .replace(/w/g, "v")
    .replace(/y/g, "i")
    .replace(/x/g, "ks");
  const first = mapped.charAt(0);
  const rest = mapped.slice(1).replace(/[aeiou]/g, "");
  return (first + rest).replace(/(.)\1+/g, "$1");
}

const DEVANAGARI = /[ऀ-ॿ]/;

interface DrugNames {
  /** Brand name sans strength, e.g. "azithral". */
  brandName: string;
  /** Molecule / generic names (strict "doctor said the molecule"). */
  genericNames: string[];
  /** Latin brand-style aliases that are short forms or mishearings. */
  looseAliases: string[];
  /** Devanagari aliases are treated as strict brand matches. */
  strictAliases: string[];
}

const NAME_CACHE = new Map<string, DrugNames>();

function namesFor(drug: DrugRecord): DrugNames {
  const cached = NAME_CACHE.get(drug.id);
  if (cached) return cached;
  const brandName = extractNameAndStrength(drug.brand).name;
  const genericFirst = extractNameAndStrength(drug.generic.split("+")[0] ?? drug.generic).name;
  const genericNames = [...new Set([drug.molecule.replace(/-/g, " "), genericFirst])].filter(
    Boolean,
  );
  const strict = new Set<string>([brandName, ...genericNames]);
  const looseAliases: string[] = [];
  const strictAliases: string[] = [];
  for (const alias of drug.aliases) {
    const name = extractNameAndStrength(alias).name;
    if (!name || strict.has(name)) continue;
    if (DEVANAGARI.test(name)) strictAliases.push(name);
    else looseAliases.push(name);
  }
  const out = { brandName, genericNames, looseAliases, strictAliases };
  NAME_CACHE.set(drug.id, out);
  return out;
}

/** True when the spoken name is the exact brand, molecule name, or a Devanagari alias. */
export function isStrictName(spokenName: string, drug: DrugRecord): boolean {
  const n = namesFor(drug);
  return (
    spokenName === n.brandName ||
    n.genericNames.includes(spokenName) ||
    n.strictAliases.includes(spokenName)
  );
}

interface Scored {
  score: number;
  by: MatchedBy;
}

function scoreName(name: string, drug: DrugRecord): Scored {
  const n = namesFor(drug);
  if (name === n.brandName || n.strictAliases.includes(name)) return { score: 1, by: "brand" };
  if (n.genericNames.includes(name)) return { score: 1, by: "generic" };
  if (n.looseAliases.includes(name)) return { score: 0.85, by: "alias" };

  let best: Scored = { score: 0, by: "none" };
  const consider = (candidate: string, by: MatchedBy) => {
    if (!candidate) return;
    let s = 0;
    if (
      name.length >= 4 &&
      candidate.length >= 4 &&
      (candidate.startsWith(name) || name.startsWith(candidate))
    ) {
      s = 0.8;
    }
    const ratio = levRatio(name, candidate);
    s = Math.max(s, ratio * 0.8);
    const pk = phoneticKey(name);
    if (pk.length >= 3 && pk === phoneticKey(candidate)) s = Math.max(s, 0.78);
    if (s > best.score) best = { score: s, by };
  };
  consider(n.brandName, "fuzzy");
  for (const g of n.genericNames) consider(g, "fuzzy");
  for (const a of [...n.looseAliases, ...n.strictAliases]) consider(a, "fuzzy");
  return best;
}

export interface MatchOptions {
  form?: DrugForm;
}

export function matchDrug(spoken: string, options: MatchOptions = {}): DrugMatch {
  const { name, strength } = extractNameAndStrength(spoken);
  const empty: DrugMatch = {
    drug: null,
    confidence: 0,
    candidates: [],
    matchedBy: "none",
    spokenName: name,
    spokenStrength: strength,
  };
  if (!name) return empty;

  const scored: { drug: DrugRecord; score: number; by: MatchedBy; order: number; tie: number }[] =
    [];
  DRUGS.forEach((drug, order) => {
    const s = scoreName(name, drug);
    if (s.score < 0.45) return;
    let score = s.score;
    if (strength !== null && drug.strengthMg !== null && s.by !== "generic") {
      if (drug.strengthMg !== strength) score *= 0.85;
    }
    // Tie-breakers (small, never push above 1): strength match, form, single-molecule, file order.
    let tie = 0;
    if (strength !== null && drug.strengthMg === strength) tie += 4;
    if (options.form && drug.form === options.form) tie += 2;
    if (!drug.generic.includes("+")) tie += 1;
    scored.push({ drug, score, by: s.by, order, tie });
  });
  if (scored.length === 0) return empty;

  scored.sort((a, b) => b.score - a.score || b.tie - a.tie || a.order - b.order);
  const top = scored[0];
  if (!top) return empty;
  const candidates = scored.slice(0, 5).map((s) => ({ drug: s.drug, score: round(s.score) }));
  if (top.score < 0.5) {
    return { ...empty, candidates, confidence: round(top.score) };
  }
  return {
    drug: top.drug,
    confidence: round(top.score),
    candidates,
    matchedBy: top.by,
    spokenName: name,
    spokenStrength: strength,
  };
}

function round(n: number): number {
  return Math.round(n * 1000) / 1000;
}
