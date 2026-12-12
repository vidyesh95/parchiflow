import { describe, expect, it } from "vitest";
import { parseDictation } from "@/lib/clinical/rx-parser";
import { applyFlagOption, dictatedName, validateRows } from "@/lib/clinical/safety";
import type { PrescriptionRow } from "@/lib/clinical/types";

const adult = { age: 35 };

function rowsFor(text: string): PrescriptionRow[] {
  const parsed = parseDictation(text, "en-IN").rows.map((r, i) => ({
    ...r,
    id: `r${i + 1}`,
    line: i + 1,
    flags: [],
    confirmed: false,
  })) as PrescriptionRow[];
  return validateRows(parsed, adult);
}

function keep(rows: PrescriptionRow[]): PrescriptionRow[] {
  const f = rows.flatMap((r) => r.flags)[0];
  if (!f) throw new Error("expected a flag");
  const idx = f.options.findIndex((o) => o.action === "keep");
  return applyFlagOption(rows, f.id, idx, adult);
}

describe("dictatedName", () => {
  it("takes the words before the first number, without the form word", () => {
    expect(dictatedName("vitamin d3 60000 once a week for 8 weeks")).toBe("Vitamin D3");
    expect(dictatedName("tab dola 650 tds for 3 days")).toBe("Dola");
    expect(dictatedName("give xyzzol 20 mg od")).toBe("Xyzzol");
  });
});

describe("Keep as dictated on a guessed match", () => {
  it("keeps the doctor's words, not the guessed brand", () => {
    const rows = rowsFor("Vitamin D3 60000 once a week for 8 weeks");
    expect(rows[0]?.flags.map((f) => f.kind)).toContain("low_confidence");
    const kept = keep(rows)[0]!;
    expect(kept.brand).toBe("Vitamin D3");
    expect(kept.drugId).toBeNull();
    expect(kept.generic).toBeNull();
    expect(kept.frequency).toBe("WEEKLY");
    expect(kept.flags).toHaveLength(0);
  });

  it("an exact match kept after another flag stays the same drug", () => {
    const rows = rowsFor("Tab Dolo 650 TDS for 3 days. Tab Crocin 500 TDS for 3 days");
    const kept = keep(rows);
    expect(kept[1]?.brand).toBe("Crocin 500");
    expect(kept[1]?.drugId).not.toBeNull();
  });
});
