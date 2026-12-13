import { capitalize, normalize, tokenize } from "./normalize";
import type { LabTest } from "./types";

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

export function canonicalLab(chunk: string): string | null {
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

export function extractLabs(fragment: string): Omit<LabTest, "id">[] {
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
