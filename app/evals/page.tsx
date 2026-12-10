import type { ReactNode } from "react";
import cases from "@/data/evals/cases.json";
import rulesData from "@/data/contraindications.json";
import report from "@/data/evals/report.json";
import type { ContraRule } from "@/lib/contracts";
import type { EvalReport } from "@/lib/evals/types";

export const metadata = { title: "ParchiFlow — Golden eval scorecard" };

const R = report as unknown as EvalReport;
const RULES = rulesData as unknown as ContraRule[];
const CASE_COUNT = (cases as unknown[]).length;

const pct = (x: number, digits = 1): string =>
  `${(x * 100).toFixed(x === 1 || x === 0 ? 0 : digits)}%`;

type Tone = "ok" | "warn" | "bad";
const TONE: Record<Tone, string> = {
  ok: "border-ok-600 bg-ok-50 text-ok-700",
  warn: "border-amber-600 bg-amber-50 text-amber-800",
  bad: "border-danger-600 bg-danger-50 text-danger-700",
};

function Tile({
  label,
  value,
  sub,
  tone,
}: {
  label: string;
  value: string;
  sub: string;
  tone: Tone;
}) {
  return (
    <div className={`rounded-2xl border-2 p-4 ${TONE[tone]}`}>
      <p className="text-xs font-semibold tracking-wider uppercase">{label}</p>
      <p className="mt-1 text-4xl font-bold tabular-nums sm:text-5xl">{value}</p>
      <p className="mt-1 text-xs opacity-80">{sub}</p>
    </div>
  );
}

function Badge({ children, tone }: { children: ReactNode; tone: Tone | "muted" }) {
  const cls = tone === "muted" ? "border-line bg-paper text-muted" : TONE[tone];
  return (
    <span
      className={`inline-block rounded-full border px-2 py-0.5 text-[11px] font-semibold ${cls}`}
    >
      {children}
    </span>
  );
}

const CATEGORY_ORDER = ["command", "clinical", "adversarial"] as const;
const SEVERITY_ORDER = { critical: 0, major: 1, minor: 2 } as const;

export default function EvalsPage() {
  const m = R.metrics;
  const reviewedCases = R.cases.filter((c) => c.doctorReviewed).length;
  const sortedRules = RULES.toSorted(
    (a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity] || a.id.localeCompare(b.id),
  );
  const reviewedRules = RULES.filter((r) => r.reviewedBy).length;

  return (
    <main className="mx-auto w-full max-w-6xl flex-1 space-y-6 px-4 py-8 sm:px-6">
      <header className="space-y-2">
        <p className="text-xs font-semibold tracking-wider text-teal-700 uppercase">
          ParchiFlow · golden eval
        </p>
        <h1 className="text-3xl font-bold sm:text-4xl">Not just Gemini plus a prompt</h1>
        <p className="max-w-3xl text-base text-muted">
          A deterministic Indian clinical engine runs with zero API keys. Every case below is
          replayed through the real engine, the grounding verifier and the safety rules on every
          run. {R.counts.passed} of {R.counts.total} cases pass ({R.counts.command} command,{" "}
          {R.counts.clinical} clinical, {R.counts.adversarial} adversarial).
        </p>
        <div className="flex flex-wrap items-center gap-2 pt-1">
          {R.gates.map((g) => (
            <Badge key={g.name} tone={g.pass ? "ok" : "bad"}>
              {g.pass ? "PASS" : "FAIL"} · {g.name} {g.op} {pct(g.threshold)} (got {pct(g.value)})
            </Badge>
          ))}
          <Badge tone="muted">engine: {R.engine}</Badge>
          <Badge tone="muted">
            generated {R.generatedAt.slice(0, 16).replace("T", " ")} UTC · p50 {m.latencyP50Ms} ms ·
            p95 {m.latencyP95Ms} ms
          </Badge>
        </div>
      </header>

      <section aria-label="Key metrics" className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Tile
          label="Critical-flag recall"
          value={pct(m.criticalRecall)}
          sub={`${m.criticalFound} of ${m.criticalExpected} critical flags raised`}
          tone={m.criticalRecall === 1 ? "ok" : "bad"}
        />
        <Tile
          label="Command accuracy"
          value={pct(m.commandAccuracy)}
          sub={`false-trigger rate ${pct(m.commandFalseTriggerRate)}`}
          tone={m.commandAccuracy >= 0.95 ? "ok" : "bad"}
        />
        <Tile
          label="Drug / dose F1"
          value={pct(m.drugDoseF1)}
          sub={`precision ${pct(m.drugDosePrecision)} · recall ${pct(m.drugDoseRecall)}`}
          tone={m.drugDoseF1 >= 0.95 ? "ok" : "warn"}
        />
        <Tile
          label="False-alarm rate"
          value={pct(m.falseAlarmRate)}
          sub="unexpected flags and findings"
          tone={m.falseAlarmRate <= 0.05 ? "ok" : "warn"}
        />
        <Tile
          label="Hallucinations caught"
          value={pct(m.hallucinationCatchRate)}
          sub={`ungrounded on real consults ${pct(m.genuineUngroundedRate)}`}
          tone={m.hallucinationCatchRate === 1 ? "ok" : "bad"}
        />
      </section>

      <section aria-label="Cases" className="rounded-xl border border-line bg-surface">
        <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-line px-4 py-3">
          <h2 className="text-xs font-semibold tracking-wider text-muted uppercase">
            Cases ({CASE_COUNT}) · {reviewedCases} doctor-reviewed
          </h2>
          <p className="text-xs text-muted">
            Doctor review is shown only when a practising doctor has signed a case off.
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead className="text-xs text-muted">
              <tr className="border-b border-line">
                <th className="px-4 py-2 font-semibold">Case</th>
                <th className="px-2 py-2 font-semibold">Category</th>
                <th className="px-2 py-2 font-semibold">Result</th>
                <th className="px-2 py-2 font-semibold">Detail</th>
                <th className="px-4 py-2 font-semibold">Review</th>
              </tr>
            </thead>
            <tbody>
              {CATEGORY_ORDER.flatMap((cat) => R.cases.filter((c) => c.category === cat)).map(
                (c) => (
                  <tr key={c.id} className="border-b border-line/60 align-top last:border-0">
                    <td className="px-4 py-2">
                      <p className="font-medium text-ink">{c.title}</p>
                      <p className="font-mono text-[11px] text-muted">{c.id}</p>
                    </td>
                    <td className="px-2 py-2 capitalize">{c.category}</td>
                    <td className="px-2 py-2">
                      <Badge tone={c.pass ? "ok" : "bad"}>{c.pass ? "PASS" : "FAIL"}</Badge>
                    </td>
                    <td className="max-w-md px-2 py-2 text-xs text-muted">{c.detail}</td>
                    <td className="px-4 py-2">
                      {c.doctorReviewed ? (
                        <Badge tone="ok">Doctor reviewed</Badge>
                      ) : (
                        <Badge tone="muted">Awaiting doctor review</Badge>
                      )}
                    </td>
                  </tr>
                ),
              )}
            </tbody>
          </table>
        </div>
      </section>

      <section
        aria-label="Second Opinion rules"
        className="rounded-xl border border-line bg-surface"
      >
        <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-line px-4 py-3">
          <h2 className="text-xs font-semibold tracking-wider text-muted uppercase">
            Second Opinion rules ({RULES.length}) · {reviewedRules} doctor-reviewed
          </h2>
          <p className="text-xs text-muted">
            Every rule is data in data/contraindications.json with a guideline source.
          </p>
        </div>
        <ul className="divide-y divide-line/60">
          {sortedRules.map((r) => (
            <li key={r.id} className="flex flex-wrap items-start gap-x-3 gap-y-1 px-4 py-2.5">
              <Badge
                tone={r.severity === "critical" ? "bad" : r.severity === "major" ? "warn" : "muted"}
              >
                {r.severity}
              </Badge>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-ink">
                  {r.title}{" "}
                  <span className="font-mono text-[11px] font-normal text-muted">{r.id}</span>
                </p>
                <p className="text-xs text-muted">
                  {r.rationale} · {r.source}
                </p>
              </div>
              {r.reviewedBy ? <Badge tone="ok">Reviewed by {r.reviewedBy}</Badge> : null}
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}
