import {
  extractNameAndStrength,
  getDrugById,
  isStrictName,
  matchDrug,
  representativeForMolecule,
} from "./drug-matcher";
import { capitalize } from "./normalize";
import { FREQ_PER_DAY } from "./types";
import type {
  DrugRecord,
  PatientInfo,
  PrescriptionRow,
  SafetyFlag,
  SafetyFlagKind,
  SafetyOption,
} from "./types";

/**
 * Deterministic safety validator. This is the ONLY authority for flags: every
 * row (source "local" or "gemini") passes through validateRows, and flags are
 * recomputed from scratch on every call (idempotent; flag ids are `${rowId}:${kind}`).
 */

const LASA_CONFIDENCE_FLOOR = 0.9;
/**
 * Below this a drug match is confirmed with the doctor. Fuzzy-only matches score <= 0.8
 * (drug-matcher), exact brand / generic 1.0, loose alias 0.85: so every "may have misheard" is asked.
 */
const LOW_CONFIDENCE_FLOOR = 0.82;
const PEDS_AGE_CUTOFF = 12;

function strengthLabel(mg: number | null): string {
  return mg === null ? "" : ` ${mg}mg`;
}

function moleculeLabel(molecule: string): string {
  return capitalize(molecule.replace(/-/g, " "));
}

function optionFor(drug: DrugRecord, strengthMg?: number | null): SafetyOption {
  const strength = strengthMg ?? drug.strengthMg;
  return {
    label: `${moleculeLabel(drug.molecule)}${strengthLabel(strength)}`,
    drugId: drug.id,
    ...(strength !== null ? { strengthMg: strength } : {}),
    action: "replace",
  };
}

const DELETE_OPTION: SafetyOption = { label: "Delete this line", action: "delete" };
const KEEP_OPTION: SafetyOption = { label: "Keep as dictated", action: "keep" };

const LEAD_WORDS = new Set([
  "tab",
  "tablet",
  "tabs",
  "cap",
  "capsule",
  "syrup",
  "syp",
  "inj",
  "injection",
  "give",
  "prescribe",
  "start",
  "add",
  "also",
  "take",
  "continue",
]);

/** The medicine name as the doctor said it: words before the first number, minus "Tab" / "give". */
export function dictatedName(rawText: string): string {
  const out: string[] = [];
  for (const t of rawText.trim().toLowerCase().split(/\s+/)) {
    if (out.length === 0 && LEAD_WORDS.has(t)) continue;
    if (/^\d/.test(t) || out.length === 3) break;
    out.push(t);
  }
  return out.map(capitalize).join(" ");
}

function resolveDrug(row: PrescriptionRow): DrugRecord | null {
  const byId = getDrugById(row.drugId);
  if (byId) return byId;
  if (row.drugId) return null; // id points at something we do not know -> unknown
  return matchDrug(row.rawText || row.brand).drug ?? null;
}

function spokenName(row: PrescriptionRow): string {
  return extractNameAndStrength(row.rawText || row.brand).name;
}

function limitPhrase(mg: number): string {
  return mg >= 1000 && mg % 1000 === 0 ? `${mg / 1000} gram` : `${mg} milligram`;
}

function flag(
  row: PrescriptionRow,
  kind: SafetyFlagKind,
  message: string,
  prompt: string,
  options: SafetyOption[],
): SafetyFlag {
  return { id: `${row.id}:${kind}`, rowId: row.id, kind, message, prompt, options };
}

/** Spoken question for a fuzzy-matched medicine. Must stay free of command / answer words. */
export function misheardPrompt(line: number, names: string[]): string {
  if (names.length === 0)
    return `Doctor, I didn't catch the medicine on line ${line}. Please say it again.`;
  const list =
    names.length > 2
      ? `${names.slice(0, -1).join(", ")} or ${names[names.length - 1]}`
      : names.join(" or ");
  return `Doctor, I may have misheard line ${line}. Did you mean ${list}?`;
}

export function validateRows(
  rows: PrescriptionRow[],
  patient: Pick<PatientInfo, "age"> & Partial<Pick<PatientInfo, "weightKg">>,
): PrescriptionRow[] {
  const weightKg = patient.weightKg ?? null;
  const isPeds = patient.age !== null && patient.age < PEDS_AGE_CUTOFF;
  const seenMolecules = new Map<string, PrescriptionRow>();

  return rows.map((row) => {
    const drug = resolveDrug(row);
    const flags: SafetyFlag[] = [];

    if (!drug) {
      if (!row.confirmed) {
        const name = row.brand || row.rawText;
        flags.push(
          flag(
            row,
            "unknown_drug",
            `Could not match "${name}" to a known medicine`,
            `I could not recognise ${name} on line ${row.line}. Say the medicine name again or delete the line.`,
            [DELETE_OPTION, KEEP_OPTION],
          ),
        );
      }
      return { ...row, flags };
    }

    const strength = row.strengthMg ?? drug.strengthMg;

    // Duplicate molecule (first occurrence is never flagged).
    const earlier = seenMolecules.get(drug.molecule);
    if (!earlier) seenMolecules.set(drug.molecule, row);

    if (row.confirmed) return { ...row, flags };

    // LASA: partner-listed molecule AND (low confidence OR spoken name not exact).
    if (drug.lasaWith.length > 0) {
      const exact = isStrictName(spokenName(row), drug);
      if (row.confidence < LASA_CONFIDENCE_FLOOR || !exact) {
        const own = optionFor(drug, strength);
        const partners = drug.lasaWith
          .map((m) => representativeForMolecule(m, strength))
          .filter((d): d is DrugRecord => d !== undefined)
          .map((d) => optionFor(d));
        const partnerNames = partners.map((p) => p.label.replace(/\s+\d+(\.\d+)?mg$/, ""));
        flags.push(
          flag(
            row,
            "lasa",
            `Look-alike / sound-alike: ${own.label} or ${partnerNames.join(" / ")}?`,
            `Doctor, did you mean ${own.label} or ${partnerNames.join(" or ")}?`,
            [own, ...partners, DELETE_OPTION, KEEP_OPTION],
          ),
        );
      }
    }

    // Paediatric: never fall back to adult ceilings for a child.
    const perDay = strength !== null ? strength * FREQ_PER_DAY[row.frequency] : null;
    const hasWeightCeiling = drug.maxMgPerKgDayPeds !== undefined && weightKg !== null;
    if (isPeds && drug.maxDailyMgPeds === null && !hasWeightCeiling) {
      const name = moleculeLabel(drug.molecule);
      flags.push(
        flag(
          row,
          "peds_unverified",
          `Paediatric ceiling not on file for ${name} — confirm weight-based dose manually`,
          `Child patient. No paediatric limit on file for ${name}. Confirm weight-based dose for line ${row.line}.`,
          [DELETE_OPTION, { label: "Dose verified for weight", action: "keep" }],
        ),
      );
    }

    // Overdose.
    const weightMax =
      isPeds && weightKg !== null && drug.maxMgPerKgDayPeds !== undefined
        ? Math.round(drug.maxMgPerKgDayPeds * weightKg)
        : null;
    const fixedMax = isPeds ? drug.maxDailyMgPeds : drug.maxDailyMgAdult;
    const max =
      weightMax !== null && fixedMax !== null
        ? Math.min(weightMax, fixedMax)
        : (weightMax ?? fixedMax);
    const weightBased = weightMax !== null && max === weightMax;
    if (perDay !== null && max !== null && perDay > max) {
      const standard =
        drug.strengthMg !== null && drug.strengthMg * FREQ_PER_DAY[row.frequency] <= max
          ? optionFor(drug, drug.strengthMg)
          : null;
      const name = moleculeLabel(drug.molecule);
      flags.push(
        flag(
          row,
          "overdose",
          `${name} ${perDay} mg/day exceeds the ${max} mg/day limit${
            weightBased
              ? ` (${drug.maxMgPerKgDayPeds} mg/kg/day × ${weightKg} kg)`
              : isPeds
                ? " (paediatric)"
                : ""
          }`,
          `Doctor, ${name} ${perDay} milligrams a day is above the ${limitPhrase(max)} limit. What dose should it be?`,
          [...(standard ? [standard] : []), DELETE_OPTION, KEEP_OPTION],
        ),
      );
    }

    // Low confidence (misheard?). A row that already has a LASA flag is asked about once, there.
    if (row.confidence < LOW_CONFIDENCE_FLOOR && !flags.some((f) => f.kind === "lasa")) {
      const seen = new Set<string>();
      const candidates = matchDrug(row.rawText || row.brand)
        .candidates.filter((c) => (seen.has(c.drug.id) ? false : (seen.add(c.drug.id), true)))
        .slice(0, 3);
      const opts = candidates.map((c) => ({ ...optionFor(c.drug), label: c.drug.brand }));
      flags.push(
        flag(
          row,
          "low_confidence",
          `Low-confidence match for "${row.brand}"`,
          misheardPrompt(
            row.line,
            opts.map((o) => o.label),
          ),
          [...opts, DELETE_OPTION, KEEP_OPTION],
        ),
      );
    }

    // Duplicate molecule.
    if (earlier) {
      flags.push(
        flag(
          row,
          "duplicate",
          `Duplicate ${moleculeLabel(drug.molecule)} (same as line ${earlier.line})`,
          `Line ${row.line} repeats ${moleculeLabel(drug.molecule)} from line ${earlier.line}. Should both stay, or only one?`,
          [DELETE_OPTION, KEEP_OPTION],
        ),
      );
    }

    return { ...row, flags };
  });
}

export function hasOpenFlags(rows: PrescriptionRow[]): boolean {
  return rows.some((r) => r.flags.length > 0);
}

export function allFlags(rows: PrescriptionRow[]): SafetyFlag[] {
  return rows.flatMap((r) => r.flags);
}

function renumber(rows: PrescriptionRow[]): PrescriptionRow[] {
  return rows.map((r, i) => ({ ...r, line: i + 1 }));
}

/** Removes a line (1-based) and renumbers the rest. */
export function deleteLine(
  rows: PrescriptionRow[],
  line: number,
  patient: Pick<PatientInfo, "age"> & Partial<Pick<PatientInfo, "weightKg">>,
): PrescriptionRow[] {
  return validateRows(renumber(rows.filter((r) => r.line !== line)), patient);
}

/** Applies one of a flag's options (replace / delete / keep) and re-validates. */
export function applyFlagOption(
  rows: PrescriptionRow[],
  flagId: string,
  optionIndex: number,
  patient: Pick<PatientInfo, "age"> & Partial<Pick<PatientInfo, "weightKg">>,
): PrescriptionRow[] {
  const row = rows.find((r) => r.flags.some((f) => f.id === flagId));
  const option = row?.flags.find((f) => f.id === flagId)?.options[optionIndex];
  if (!row || !option) return rows;

  if (option.action === "delete") return deleteLine(rows, row.line, patient);

  if (option.action === "keep") {
    // "Keep as dictated" on a guessed match keeps the doctor's own words, never the guess:
    // "Vitamin D3 60000" must not become "Neurobion Forte 60000 mg".
    const guessed =
      row.drugId !== null && row.flags.some((f) => f.id === flagId && f.kind === "low_confidence");
    const kept: PrescriptionRow = guessed
      ? {
          ...row,
          drugId: null,
          brand: dictatedName(row.rawText) || row.brand,
          generic: null,
          brandPriceInr: null,
          genericPriceInr: null,
          confirmed: true,
        }
      : { ...row, confirmed: true };
    return validateRows(
      rows.map((r) => (r.id === row.id ? kept : r)),
      patient,
    );
  }

  const drug = getDrugById(option.drugId);
  if (!drug) return rows;
  return validateRows(
    rows.map((r) =>
      r.id === row.id
        ? {
            ...r,
            drugId: drug.id,
            rawText: `${drug.form} ${drug.brand}`,
            form: drug.form,
            brand: drug.brand,
            generic: drug.generic,
            strengthMg: option.strengthMg ?? drug.strengthMg,
            brandPriceInr: drug.brandPriceInr,
            genericPriceInr: drug.genericPriceInr,
            confidence: 1,
            confirmed: false,
          }
        : r,
    ),
    patient,
  );
}
