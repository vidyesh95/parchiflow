import type { SymptomChip } from "@/lib/clinical/types";
import { EmptyState, Section } from "./Section";

interface SymptomTimelineProps {
  symptoms: SymptomChip[];
}

function chipLabel(s: SymptomChip): string {
  if (s.negated) return `No ${s.term.toLowerCase()}`;
  return s.durationDays
    ? `${s.term} · ${s.durationDays} ${s.durationDays === 1 ? "day" : "days"}`
    : s.term;
}

export function SymptomTimeline({ symptoms }: SymptomTimelineProps) {
  return (
    <Section title="Symptom timeline">
      {symptoms.length === 0 ? (
        <EmptyState>Symptoms heard in the consultation appear here.</EmptyState>
      ) : (
        <ul className="flex flex-wrap gap-2">
          {symptoms.map((s) => (
            <li
              key={s.id}
              title={s.source ? `Heard: "${s.source}"` : undefined}
              className={`rounded-full border px-3 py-1 text-sm font-medium ${
                s.negated
                  ? "border-line bg-paper text-muted line-through"
                  : "border-teal-300 bg-teal-50 text-teal-900"
              }`}
            >
              {chipLabel(s)}
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}
