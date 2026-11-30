import type { Nudge } from "@/lib/clinical/types";
import { EmptyState, Section } from "./Section";

interface NudgeCardsProps {
  nudges: Nudge[];
}

export function NudgeCards({ nudges }: NudgeCardsProps) {
  const open = nudges.filter((n) => !n.asked);
  const done = nudges.filter((n) => n.asked);

  return (
    <Section
      title="AI nudges"
      aside={
        open.length > 0 ? (
          <span className="text-sm font-semibold text-teal-700">{open.length} to ask</span>
        ) : null
      }
    >
      {nudges.length === 0 ? (
        <EmptyState>Suggested follow-up questions appear as the consult unfolds.</EmptyState>
      ) : (
        <ul className="space-y-2">
          {open.map((n) => (
            <li
              key={n.id}
              className="rounded-lg bg-ink px-4 py-3 text-lg leading-snug font-semibold text-surface"
            >
              <span className="mr-2 text-teal-300">Ask:</span>
              {n.question.replace(/^ask:\s*/i, "")}
            </li>
          ))}
          {done.map((n) => (
            <li
              key={n.id}
              className="flex items-center justify-between gap-3 rounded-lg border border-line bg-paper px-4 py-1.5 text-sm text-muted"
            >
              <span className="truncate">{n.question.replace(/^ask:\s*/i, "")}</span>
              <span className="shrink-0 font-semibold text-ok-700">Asked ✓</span>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}
