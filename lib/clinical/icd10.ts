/**
 * ICD-10 (WHO edition) codes for the provisional diagnoses ParchiFlow writes on the OPD case paper.
 * Matched on the diagnosis text, most specific first. Unknown diagnosis → null (print "—"):
 * a wrong code on a medical record is worse than none.
 *
 * Codes checked against ICD-10 5th edition (NHS classification browser, WHO-based) and
 * ICD-10-GM (gesund.bund.de) on 12 Dec 2026. Dengue uses the 2016 WHO revision (A97.x), not
 * the older A90/A91 still found in some lists.
 */
export interface Icd10Code {
  code: string;
  label: string;
}

const RULES: ReadonlyArray<{ re: RegExp; code: string; label: string }> = [
  { re: /\bdengue\b/i, code: "A97.9", label: "Dengue, unspecified" },
  { re: /\b(typhoid|enteric fever)\b/i, code: "A01.0", label: "Typhoid fever" },
  { re: /\bmalaria\b/i, code: "B54", label: "Unspecified malaria" },
  {
    re: /\b(gastro-?enteritis|diarrho?ea)\b/i,
    code: "A09.9",
    label: "Gastroenteritis and colitis of unspecified origin",
  },
  { re: /\bAGE\b/, code: "A09.9", label: "Gastroenteritis and colitis of unspecified origin" },
  { re: /\b(acid[- ]peptic|gastritis|apd)\b/i, code: "K29.7", label: "Gastritis, unspecified" },
  { re: /\bdyspepsia\b/i, code: "K30", label: "Functional dyspepsia" },
  { re: /\b(pharyngitis|sore throat)\b/i, code: "J02.9", label: "Acute pharyngitis, unspecified" },
  {
    re: /\b(urti|upper respiratory( tract)? infection)\b/i,
    code: "J06.9",
    label: "Acute upper respiratory infection, unspecified",
  },
  {
    re: /\b(common cold|coryza|nasopharyngitis|cold)\b/i,
    code: "J00",
    label: "Acute nasopharyngitis [common cold]",
  },
  {
    re: /\bviral (fever|pyrexia|infection)\b/i,
    code: "B34.9",
    label: "Viral infection, unspecified",
  },
  { re: /\b(fever|pyrexia)\b/i, code: "R50.9", label: "Fever, unspecified" },
  { re: /\bcough\b/i, code: "R05", label: "Cough" },
];

export function icd10For(diagnosis: string | null | undefined): Icd10Code | null {
  const text = diagnosis?.trim();
  if (!text) return null;
  const hit = RULES.find((r) => r.re.test(text));
  return hit ? { code: hit.code, label: hit.label } : null;
}
