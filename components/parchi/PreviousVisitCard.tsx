import { getDrugById } from "@/lib/clinical/drug-matcher";
import { formatVisitDate } from "@/lib/visit/format";
import type { PreviousVisit } from "@/lib/visit/types";
import type { Stage } from "@/lib/workflow/types";

export interface PreviousVisitCardProps {
  visit: PreviousVisit;
  stage: Stage;
  /** Medicines of the visit not yet on today's parchi. */
  repeatCount: number;
  onRepeat: () => void;
  onDismiss: () => void;
}

export function PreviousVisitCard({
  visit,
  stage,
  repeatCount,
  onRepeat,
  onDismiss,
}: PreviousVisitCardProps) {
  const locked = stage === "COMMITTED" || stage === "SAFETY_HOLD";
  const canRepeat = !locked && repeatCount > 0;
  const when = formatVisitDate(visit.date, true);
  return (
    <section
      aria-label="Previous visit"
      className="flex min-w-0 flex-col gap-2 rounded-xl border border-teal-200 bg-teal-50/60 px-4 py-3 text-sm text-ink"
    >
      <p className="text-[10px] font-semibold tracking-wider text-teal-800 uppercase">
        Follow-up · last visit {when || "date unknown"} · Visit {visit.visitNo}
      </p>

      {visit.complaints.length > 0 ? (
        <p className="break-words">
          <span className="font-semibold">Complaints: </span>
          {visit.complaints.map((c) => (c.days ? `${c.term} (${c.days} d)` : c.term)).join(", ")}
        </p>
      ) : null}

      {visit.diagnosis ? (
        <p className="break-words">
          <span className="font-semibold">Dx: </span>
          {visit.diagnosis}
          {visit.icd10 ? ` (${visit.icd10})` : ""}
        </p>
      ) : null}

      {visit.meds.length > 0 ? (
        <ul className="flex flex-col gap-0.5" aria-label="Previous prescription">
          {visit.meds.map((m) => (
            <li key={m.drugId} className="break-words">
              {getDrugById(m.drugId)?.brand ?? m.drugId} · {m.frequency} ·{" "}
              {m.durationDays
                ? `${m.durationDays} day${m.durationDays === 1 ? "" : "s"}`
                : "as advised"}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-muted">No medicines on that paper.</p>
      )}

      {visit.labs.length > 0 ? (
        <p className="break-words">
          <span className="font-semibold">Labs: </span>
          {visit.labs.join(", ")}
        </p>
      ) : null}

      <p className="text-xs text-muted">Allergies aren&apos;t carried on the paper — ask again.</p>

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={!canRepeat}
          onClick={onRepeat}
          className="rounded-lg bg-teal-700 px-3 py-1.5 text-sm font-semibold text-white hover:bg-teal-800 disabled:cursor-not-allowed disabled:opacity-50"
        >
          Repeat medicines ({repeatCount})
        </button>
        <button
          type="button"
          onClick={onDismiss}
          className="rounded-lg border border-line bg-surface px-3 py-1.5 text-sm font-medium hover:bg-paper"
        >
          Dismiss
        </button>
      </div>
    </section>
  );
}
