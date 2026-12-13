import regionalData from "@/data/regional.json";
import { getDrugById } from "./drug-matcher";
import { FREQ_PER_DAY } from "./types";
import type { LangCode, PrescriptionRow, RegionalInstruction, RegionalTemplate } from "./types";

const TEMPLATE = regionalData as unknown as RegionalTemplate;

export function instructionFor(row: PrescriptionRow, lang: LangCode): RegionalInstruction {
  const pick = (map: Partial<Record<LangCode, string>> | undefined): string =>
    map?.[lang] ?? map?.["en-IN"] ?? "";

  const parts = [
    pick(TEMPLATE.frequency[row.frequency]),
    pick(TEMPLATE.meal[row.meal]),
    row.durationDays ? pick(TEMPLATE.duration).replace("{n}", String(row.durationDays)) : "",
  ].filter((p) => p.length > 0);

  const strength =
    row.strengthMg !== null && !row.brand.includes(String(row.strengthMg))
      ? ` ${row.strengthMg}mg`
      : "";
  const head = `${row.form} ${row.brand}${strength}`;
  return { rowId: row.id, lang, text: parts.length > 0 ? `${head} - ${parts.join(", ")}` : head };
}

export interface Savings {
  brandTotal: number;
  genericTotal: number;
  saved: number;
  pct: number;
}

function packsNeeded(row: PrescriptionRow): number {
  const drug = getDrugById(row.drugId);
  const countable = row.form === "Tab" || row.form === "Cap" || row.form === "Sachet";
  if (!drug || !countable || !row.durationDays) return 1;
  return Math.max(
    1,
    Math.ceil((FREQ_PER_DAY[row.frequency] * row.durationDays) / drug.unitsPerPack),
  );
}

/** Course-scaled brand vs Jan Aushadhi (generic) cost. Null-safe: rows without prices are skipped. */
export function savings(rows: PrescriptionRow[]): Savings {
  let brandTotal = 0;
  let genericTotal = 0;
  for (const row of rows) {
    if (row.brandPriceInr === null || row.genericPriceInr === null) continue;
    const packs = packsNeeded(row);
    brandTotal += row.brandPriceInr * packs;
    genericTotal += row.genericPriceInr * packs;
  }
  const saved = Math.max(0, brandTotal - genericTotal);
  const pct = brandTotal > 0 ? Math.round((saved / brandTotal) * 100) : 0;
  return {
    brandTotal: round2(brandTotal),
    genericTotal: round2(genericTotal),
    saved: round2(saved),
    pct,
  };
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}
