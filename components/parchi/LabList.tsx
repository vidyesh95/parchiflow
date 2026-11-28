import type { LabTest } from "@/lib/clinical/types";
import { EmptyState, Section } from "./Section";

interface LabListProps {
  labs: LabTest[];
}

export function LabList({ labs }: LabListProps) {
  return (
    <Section title="Labs">
      {labs.length === 0 ? (
        <EmptyState>No tests ordered yet.</EmptyState>
      ) : (
        <ul className="flex flex-wrap gap-2">
          {labs.map((l) => (
            <li
              key={l.id}
              className="rounded-md border border-line bg-paper px-3 py-1 text-sm font-medium text-ink"
            >
              {l.name}
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}
