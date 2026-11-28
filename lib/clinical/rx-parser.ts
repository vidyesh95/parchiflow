import { matchDrug } from "./drug-matcher";
import { findMatches } from "./lexicon";
import type { LexMatch } from "./lexicon";
import { capitalize, isNumberToken, normalize, tokenize } from "./normalize";
import type {
  DictationParse,
  DrugForm,
  FrequencyCode,
  LabTest,
  LangCode,
  MealTiming,
} from "./types";

type ParsedRow = DictationParse["rows"][number];

const DX_RE = /^\s*(?:the\s+)?(?:diagnosis|dx|nidan|निदान|डायग्नोसिस)\s*(?:is\b|hai\b|है|:|-)?\s*(.*)$/i;
const FORM_CUT_RE = /\b(?:tab|tablet|cap|capsule|syp|syrup|inj)\b/i;
const ADVISE_RE = /\b(?:advise|advice|suggest|investigations?)\b/i;
const TEST_SUFFIX_RE = /(?:test|tests|jaanch|jach|karwao|karao|karwana|karwa|kijiye|करवाओ|करवा|जांच)/;

/* ------------------------------------------------------------------ */
/* Labs                                                                */
/* ------------------------------------------------------------------ */

const LAB_RULES: [RegExp, string][] = [
  [/\bcbc\b|complete blood count|hemogram/, "CBC"],
  [/dengue|\bns ?1\b/, "Dengue NS1 Antigen"],
  [/pylori|pylory/, "H. pylori stool antigen"],
  [/widal/, "Widal test"],
  [/typhidot/, "Typhidot IgM"],
  [/\bmp\b|malaria|\bmprdt\b/, "Malaria parasite (MP) smear / RDT"],
  [/\blft\b|liver function/, "LFT"],
  [/\bkft\b|\brft\b|renal|kidney|creatinine/, "Kidney function test (KFT)"],
  [/urine/, "Urine routine & microscopy"],
  [/stool/, "Stool routine"],
  [/hba1c|\ba1c\b/, "HbA1c"],
  [/\bfbs\b|\bppbs\b|\brbs\b|blood sugar|\bsugar\b/, "Blood glucose (fasting / PP)"],
  [/\btsh\b|thyroid/, "TSH"],
  [/\becg\b|\bekg\b/, "ECG"],
  [/chest x ?ray|chest xray/, "Chest X-ray"],
  [/x ?ray/, "X-ray"],
  [/\busg\b|ultrasound|sonography/, "USG abdomen"],
  [/lipid/, "Lipid profile"],
  [/\besr\b/, "ESR"],
  [/\bcrp\b/, "CRP"],
  [/electrolyte/, "Serum electrolytes"],
  [/blood culture/, "Blood culture"],
  [/throat swab/, "Throat swab culture"],
];

function canonicalLab(chunk: string): string | null {
  const norm = normalize(chunk);
  if (!norm) return null;
  for (const [re, name] of LAB_RULES) if (re.test(norm)) return name;
  const tokens = tokenize(norm);
  const last = tokens[tokens.length - 1];
  if (last && (last === "test" || last === "profile") && tokens.length >= 2) {
    return capitalize(tokens.slice(0, -1).join(" ")) + " test";
  }
  return null;
}

function extractLabs(fragment: string): Omit<LabTest, "id">[] {
  const chunks = fragment
    .split(/,|&|\+|\band\b|\baur\b|\bani\b|और|आणि/i)
    .map((c) => c.trim())
    .filter(Boolean);
  const out: Omit<LabTest, "id">[] = [];
  for (const chunk of chunks) {
    const name = canonicalLab(chunk);
    if (name && !out.some((l) => l.name === name)) out.push({ name, rawText: chunk });
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Rows                                                                */
/* ------------------------------------------------------------------ */

function strengthFrom(tokens: string[], idx: number): number {
  const base = Number(tokens[idx]);
  const unit = tokens[idx + 1];
  if (unit === "mcg") return base / 1000;
  if (unit === "gm" || unit === "g") return base * 1000;
  return base;
}

function parseSegment(formTerm: DrugForm | null, segTokens: string[], rawText: string): ParsedRow | null {
  const matches = findMatches(segTokens);
  const claimed = new Set<number>();
  for (const m of matches) {
    if (m.entry.category === "frequency" || m.entry.category === "meal" || m.entry.category === "duration") {
      for (let i = m.start; i < m.end; i++) claimed.add(i);
    }
  }
  const first = (cat: LexMatch["entry"]["category"]) => matches.find((m) => m.entry.category === cat);

  const freqMatch = first("frequency");
  const mealMatch = first("meal");
  const durMatch = first("duration");

  // Name ends at the first strength number, schedule keyword, or "for".
  let nameEnd = segTokens.length;
  let strengthIdx = -1;
  for (let i = 0; i < segTokens.length; i++) {
    const tok = segTokens[i] ?? "";
    if (claimed.has(i) || tok === "for") {
      nameEnd = i;
      break;
    }
    if (isNumberToken(tok)) {
      strengthIdx = i;
      nameEnd = i;
      break;
    }
  }
  const nameTokens = segTokens.slice(0, nameEnd).filter((t) => t !== "mg");
  if (nameTokens.length === 0) return null;
  const strength = strengthIdx >= 0 ? strengthFrom(segTokens, strengthIdx) : null;
  const spoken = `${nameTokens.join(" ")}${strength !== null ? ` ${strength}` : ""}`;

  const match = matchDrug(spoken, formTerm ? { form: formTerm } : {});
  const drug = match.drug;
  const frequency = (freqMatch?.entry.term as FrequencyCode | undefined) ?? "OD";
  const meal = (mealMatch?.entry.term as MealTiming | undefined) ?? "any";
  const durationDays = durMatch ? Number(durMatch.entry.term) : null;

  if (!drug) {
    return {
      drugId: null,
      rawText,
      form: formTerm ?? "Tab",
      brand: capitalize(nameTokens.join(" ")),
      generic: null,
      strengthMg: strength,
      frequency,
      durationDays,
      meal,
      brandPriceInr: null,
      genericPriceInr: null,
      confidence: match.confidence,
      source: "local",
    };
  }

  const generic = match.matchedBy === "generic";
  const strengthMg = strength ?? drug.strengthMg;
  const brand = generic
    ? `${capitalize(match.spokenName)}${strengthMg !== null ? ` ${strengthMg}` : ""}`
    : drug.brand;
  return {
    drugId: drug.id,
    rawText,
    form: drug.form,
    brand,
    generic: drug.generic,
    strengthMg,
    frequency,
    durationDays,
    meal,
    // A generic order carries no brand premium.
    brandPriceInr: generic ? drug.genericPriceInr : drug.brandPriceInr,
    genericPriceInr: drug.genericPriceInr,
    confidence: match.confidence,
    source: "local",
  };
}

function parseRows(fragment: string): ParsedRow[] {
  const tokens = tokenize(normalize(fragment));
  if (tokens.length === 0) return [];
  const matches = findMatches(tokens);
  const forms = matches.filter((m) => m.entry.category === "form");
  const rows: ParsedRow[] = [];

  if (forms.length === 0) {
    // Bare "Dolo 650 TDS for 5 days": accept only with a schedule keyword and a confident drug match.
    const hasSchedule = matches.some((m) => m.entry.category === "frequency" || m.entry.category === "duration");
    if (!hasSchedule) return [];
    const row = parseSegment(null, tokens, tokens.join(" "));
    if (row && row.confidence >= 0.75) rows.push(row);
    return rows;
  }

  forms.forEach((form, i) => {
    const next = forms[i + 1];
    const segTokens = tokens.slice(form.end, next ? next.start : tokens.length);
    const seg = [...segTokens];
    while (seg.length > 0 && ["and", "aur", "ani", "और", "आणि"].includes(seg[seg.length - 1] ?? "")) seg.pop();
    const row = parseSegment(form.entry.term as DrugForm, seg, `${form.phrase} ${seg.join(" ")}`.trim());
    if (row) rows.push(row);
  });
  return rows;
}

/* ------------------------------------------------------------------ */

export function parseDictation(text: string, _lang: LangCode): DictationParse {
  const cleaned = text.replace(/\bh\.\s*pylori/gi, "H pylori");
  const sentences = cleaned
    .split(/[.?!।\n]+/)
    .map((s) => s.trim())
    .filter(Boolean);

  let diagnosis: string | null = null;
  const rows: ParsedRow[] = [];
  const labs: Omit<LabTest, "id">[] = [];
  const addLabs = (found: Omit<LabTest, "id">[]) => {
    for (const l of found) if (!labs.some((x) => x.name === l.name)) labs.push(l);
  };

  for (const sentence of sentences) {
    let work = sentence;

    // Split off "advise ..." so rows and labs in one sentence both parse.
    const adv = ADVISE_RE.exec(work);
    let labFragment: string | null = null;
    if (adv) {
      labFragment = work.slice(adv.index + adv[0].length);
      work = work.slice(0, adv.index);
    }

    const dx = DX_RE.exec(work);
    if (dx) {
      let rest = (dx[1] ?? "").trim();
      const cut = FORM_CUT_RE.exec(rest);
      const afterDx = cut ? rest.slice(cut.index) : "";
      if (cut) rest = rest.slice(0, cut.index);
      rest = rest.replace(/\s+(?:hai|है)\s*$/i, "").trim();
      if (rest) diagnosis = capitalize(rest);
      work = afterDx;
    }

    if (work.trim()) {
      const parsed = parseRows(work);
      if (parsed.length > 0) {
        rows.push(...parsed);
      } else if (!labFragment && TEST_SUFFIX_RE.test(normalize(work))) {
        // "CBC test karwao", "dengue NS1 karao"
        addLabs(extractLabs(work.replace(/\b(?:karwao|karao|karwana|kijiye)\b|करवाओ|करवा/gi, " ")));
      }
    }
    if (labFragment) addLabs(extractLabs(labFragment));
  }

  return { diagnosis, rows, labs };
}
