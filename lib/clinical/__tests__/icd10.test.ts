import { describe, expect, it } from "vitest";
import { icd10For } from "../icd10";

describe("icd10For", () => {
  it.each([
    ["Dengue Fever", "A97.9"],
    ["Dengue Fever (suspected)", "A97.9"],
    ["Enteric Fever (Typhoid)", "A01.0"],
    ["Malaria", "B54"],
    ["Acute Gastroenteritis", "A09.9"],
    ["AGE with mild dehydration", "A09.9"],
    ["Acid Peptic Disease / Gastritis", "K29.7"],
    ["Acute Pharyngitis", "J02.9"],
    ["Upper Respiratory Tract Infection", "J06.9"],
    ["URTI", "J06.9"],
    ["Common cold", "J00"],
    ["Viral Pyrexia", "B34.9"],
    ["Viral fever", "B34.9"],
    ["Fever", "R50.9"],
    ["Cough", "R05"],
  ])("%s → %s", (dx, code) => {
    expect(icd10For(dx)?.code).toBe(code);
  });

  it("returns null when it does not know the diagnosis", () => {
    expect(icd10For("Plantar fasciitis")).toBeNull();
    expect(icd10For("")).toBeNull();
    expect(icd10For(null)).toBeNull();
  });

  it("does not read the word 'age' as gastroenteritis", () => {
    expect(icd10For("Knee pain, old age")).toBeNull();
  });
});
