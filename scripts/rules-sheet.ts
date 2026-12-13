/**
 * Generates docs/rules-sheet.md from data/contraindications.json so a doctor
 * can review every Second Opinion rule on a phone.
 * Run: pnpm rules:sheet
 */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { ContraRule } from "@/lib/contracts";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const rules = JSON.parse(
  readFileSync(resolve(root, "data/contraindications.json"), "utf8"),
) as ContraRule[];

const SEVERITY_ORDER = { critical: 0, major: 1, minor: 2 } as const;

const list = (xs: string[] | undefined): string =>
  (xs ?? []).map((x) => x.replace(/_/g, " ")).join(", ");
const cell = (s: string): string => s.replace(/\|/g, "\\|").replace(/\n/g, " ");

function triggerInWords(r: ContraRule): string {
  const t = r.trigger;
  const extras: string[] = [];
  if (t.excludes?.length) extras.push(`not if: ${list(t.excludes)}`);
  if (t.excludeFeverMinDays) extras.push(`not if fever lasts ${t.excludeFeverMinDays}+ days`);
  const tail = extras.length ? ` (${extras.join("; ")})` : "";
  switch (r.kind) {
    case "drug_disease":
      return `Suspected / documented ${list(t.conditions)} AND prescribed ${list(t.molecules)}${tail}`;
    case "drug_drug":
      return `Prescribed ${list(t.molecules)} together with ${list(t.withMolecules)}${tail}`;
    case "stewardship":
      return `Cold/cough/throat symptoms (${list(t.conditions)}) AND antibiotic prescribed (${list(t.molecules)})${tail}`;
    case "missing_test":
      return `Fever lasting ${t.minDurationDays}+ days AND none of these ordered: ${list(t.expects)}`;
    case "missing_drug":
      return `${list(t.conditions)} AND no ${list(t.expects).toUpperCase()} prescribed`;
    case "age": {
      const age = t.maxAgeYears ? `patient under ${t.maxAgeYears} years` : "patient age";
      return `${age} AND prescribed ${list(t.molecules)}`;
    }
    case "allergy":
      return t.conditions?.[0] === "*"
        ? "Prescribed drug is exactly the drug named in the patient's recorded allergies"
        : `Recorded allergy (${list(t.conditions)}) AND prescribed ${list(t.molecules)}`;
  }
}

const sorted = [...rules].sort(
  (a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity], // stable: keeps file order within a severity
);

const lines = [
  "# ParchiFlow Second Opinion — rules for doctor review",
  "",
  "ParchiFlow only *suggests*. The doctor always decides. Each rule below can raise a flag with a citation; please mark any rule that is wrong, too strict, too loose, or missing context in the last column.",
  "",
  `${sorted.length} rules. Severity: critical = likely harm, major = significant, minor = worth a look.`,
  "",
  "| # | Rule | Severity | Trigger | Why | Suggestion | Source | Doctor comment |",
  "|---|------|----------|---------|-----|------------|--------|----------------|",
  ...sorted.map((r, i) =>
    [
      i + 1,
      `**${cell(r.title)}** (\`${r.id}\`)`,
      r.severity,
      cell(triggerInWords(r)),
      cell(r.rationale),
      cell(r.suggestion),
      cell(r.source),
      "",
    ]
      .join(" | ")
      .replace(/^/, "| ")
      .replace(/$/, " |"),
  ),
  "",
];

const out = resolve(root, "docs/rules-sheet.md");
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, lines.join("\n"));
console.log(`Wrote ${out} (${sorted.length} rules)`);
