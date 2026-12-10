import { suggestedTestsForTop } from "@/lib/clinical/suggested-labs";
import type { Differential, LabTest } from "@/lib/clinical/types";
import { EmptyState, Section } from "./Section";

interface DifferentialsProps {
  items: Differential[];
  labs?: LabTest[];
}

const LIKELIHOOD: Record<Differential["likelihood"], string> = {
  high: "bg-teal-700 text-white",
  medium: "bg-teal-100 text-teal-900",
  low: "bg-line text-ink",
};

export function Differentials({ items, labs = [] }: DifferentialsProps) {
  const tests = suggestedTestsForTop(items, labs);
  return (
    <Section title="Differentials">
      {items.length === 0 ? (
        <EmptyState>Likely diagnoses are ranked here once enough symptoms are heard.</EmptyState>
      ) : (
        <ul className="space-y-2">
          {items.map((d, i) => (
            <li
              key={d.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line bg-paper px-3 py-2"
            >
              <div className="min-w-0">
                <p className="text-sm font-semibold text-ink">{d.name}</p>
                {d.badge ? (
                  <span className="mt-1 inline-block rounded border border-teal-300 bg-teal-50 px-1.5 py-0.5 text-[11px] font-semibold text-teal-800">
                    {d.badge}
                  </span>
                ) : null}
              </div>
              <span
                className={`rounded-full px-2.5 py-0.5 text-xs font-semibold capitalize ${LIKELIHOOD[d.likelihood]}`}
              >
                {d.likelihood}
              </span>
              {i === 0 && tests.length > 0 ? (
                <p className="basis-full flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-muted">
                  <span className="font-semibold text-ink">Suggested tests:</span>
                  {tests.map((t, j) => (
                    <span key={t.name} className="inline-flex items-center gap-1.5">
                      {j > 0 ? <span aria-hidden="true">·</span> : null}
                      <span className={t.ordered ? "text-ok-700" : "font-medium text-ink"}>
                        {t.name}
                        {t.ordered ? (
                          <>
                            {" "}
                            <span aria-hidden="true">✓</span>
                            <span className="sr-only"> ordered</span>
                          </>
                        ) : null}
                      </span>
                    </span>
                  ))}
                </p>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}
