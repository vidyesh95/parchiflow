import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import casesData from "@/data/evals/cases.json";
import { runGemini } from "../gemini";
import { runEval } from "../run";
import type { EvalCase } from "../types";

const cases = casesData as unknown as EvalCase[];
const root = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const pct = (x: number): string => `${(x * 100).toFixed(1)}%`;

describe("golden eval", () => {
  it("runs every case and meets the hard gates", async () => {
    const report = runEval(cases);
    if (process.env.EVAL_GEMINI === "1") {
      report.gemini = await runGemini(cases);
    }
    if (process.env.EVAL_WRITE === "1") {
      const out = resolve(root, "data/evals/report.json");
      mkdirSync(dirname(out), { recursive: true });
      writeFileSync(out, `${JSON.stringify(report, null, 2)}\n`);
    }

    const m = report.metrics;
    const lines = [
      "",
      `ParchiFlow golden eval: ${report.counts.passed}/${report.counts.total} cases pass (${report.counts.command} command, ${report.counts.clinical} clinical, ${report.counts.adversarial} adversarial)`,
      `  critical-flag recall   ${pct(m.criticalRecall)}  (${m.criticalFound}/${m.criticalExpected})`,
      `  command accuracy       ${pct(m.commandAccuracy)}  (false-trigger ${pct(m.commandFalseTriggerRate)})`,
      `  drug/dose F1           ${pct(m.drugDoseF1)}  (P ${pct(m.drugDosePrecision)}, R ${pct(m.drugDoseRecall)})`,
      `  false-alarm rate       ${pct(m.falseAlarmRate)}`,
      `  hallucinations caught  ${pct(m.hallucinationCatchRate)}  (genuine rows ungrounded: ${pct(m.genuineUngroundedRate)})`,
      `  latency per case       p50 ${m.latencyP50Ms} ms, p95 ${m.latencyP95Ms} ms`,
      ...report.gates.map(
        (g) =>
          `  GATE ${g.pass ? "PASS" : "FAIL"}  ${g.name} ${g.op} ${pct(g.threshold)} (got ${pct(g.value)})`,
      ),
      ...report.cases.filter((c) => !c.pass).map((c) => `  FAIL ${c.id}: ${c.detail}`),
      report.gemini.ran
        ? `  gemini: ${JSON.stringify(report.gemini)}`
        : `  gemini: skipped (${report.gemini.reason ?? "off"})`,
      "",
    ];
    // oxlint-disable-next-line no-console -- the scorecard is the output of `pnpm eval`
    console.log(lines.join("\n"));

    for (const g of report.gates)
      expect(g.pass, `${g.name}: ${g.value} (needs ${g.op} ${g.threshold})`).toBe(true);
  }, 300_000);
});
