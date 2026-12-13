import type { AdviceItem } from "@/lib/clinical/types";
import { Section } from "./Section";

interface AdviceListProps {
  advice: AdviceItem[];
  /** Parchi is committed: hide the remove buttons. */
  locked?: boolean;
  onRemove: (id: string) => void;
}

/** Patient instructions dictated by the doctor (fluids, rest, diet, follow-up). Hidden when empty. */
export function AdviceList({ advice, locked = false, onRemove }: AdviceListProps) {
  if (advice.length === 0) return null;
  return (
    <Section title="Advice">
      <ul className="flex flex-col gap-2">
        {advice.map((a) => {
          const gloss = a.en && a.en.trim().toLowerCase() !== a.text.trim().toLowerCase();
          return (
            <li
              key={a.id}
              className="flex items-start justify-between gap-2 rounded-md border border-line bg-paper px-3 py-1.5"
            >
              <div className="min-w-0">
                <p className="text-sm font-medium text-ink">
                  {a.text}
                  {a.source === "gemini" ? (
                    <span title="Added by Gemini" className="ml-1.5 text-xs text-teal-700">
                      ✦
                    </span>
                  ) : null}
                </p>
                {gloss ? <p className="text-xs text-muted">{a.en}</p> : null}
              </div>
              {locked ? null : (
                <button
                  type="button"
                  onClick={() => onRemove(a.id)}
                  aria-label={`Remove advice: ${a.text}`}
                  className="grid size-6 shrink-0 place-items-center rounded-md border border-line text-base leading-none text-muted hover:bg-danger-50 hover:text-danger-700"
                >
                  <span aria-hidden>×</span>
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </Section>
  );
}
