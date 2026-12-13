import { savings } from "@/lib/clinical";
import { janAushadhiLabel } from "@/lib/clinical/jan-aushadhi";
import type { FrequencyCode, PrescriptionRow, SafetyOption } from "@/lib/clinical/types";
import { EmptyState, Section } from "./Section";

interface PrescriptionTableProps {
  rows: PrescriptionRow[];
  /** Parchi is committed: hide edit controls. */
  locked?: boolean;
  onResolve: (flagId: string, optionIndex: number) => void;
  onDelete: (line: number) => void;
  /** Doctor-controlled Jan Aushadhi (generic) column + savings visibility. */
  showGeneric: boolean;
  onShowGenericChange: (on: boolean) => void;
}

const SCHEDULE: Record<FrequencyCode, string> = {
  OD: "1-0-0",
  BD: "1-0-1",
  TDS: "1-1-1",
  QID: "1-1-1-1",
  HS: "0-0-1",
  SOS: "as needed",
  STAT: "once, now",
  WEEKLY: "once a week",
};

const MEAL: Record<PrescriptionRow["meal"], string> = {
  after_food: "After food",
  before_food: "Before food",
  empty_stomach: "Empty stomach",
  any: "Any time",
};

const inr = (n: number) => `₹${Number.isInteger(n) ? n : n.toFixed(2)}`;

function optionLabel(o: SafetyOption): string {
  if (o.action === "replace") return `Use ${o.label}`;
  if (o.action === "delete") return "Delete line";
  return "Keep (doctor confirmed)";
}

function savePct(r: PrescriptionRow): number | null {
  if (r.brandPriceInr === null || r.genericPriceInr === null || r.brandPriceInr <= 0) return null;
  const pct = Math.round(((r.brandPriceInr - r.genericPriceInr) / r.brandPriceInr) * 100);
  return pct > 0 ? pct : null;
}

function WarnIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      className="mt-0.5 size-5 shrink-0"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M12 3 2 20h20L12 3Z" />
      <path d="M12 10v4M12 17.5h.01" />
    </svg>
  );
}

export function PrescriptionTable({
  rows,
  locked = false,
  onResolve,
  onDelete,
  showGeneric,
  onShowGenericChange,
}: PrescriptionTableProps) {
  const total = savings(rows);
  const openCount = rows.filter((r) => r.flags.length > 0 && !r.confirmed).length;

  return (
    <Section
      title="Prescription (Rx)"
      aside={
        locked ? (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-paper px-2.5 py-0.5 text-xs font-bold text-muted">
            <svg
              viewBox="0 0 24 24"
              className="size-3.5"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.4"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden
            >
              <rect x="5" y="11" width="14" height="9" rx="2" />
              <path d="M8 11V8a4 4 0 0 1 8 0v3" />
            </svg>
            Locked · Reopen to edit
          </span>
        ) : openCount > 0 ? (
          <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-bold text-amber-800">
            {openCount} to confirm
          </span>
        ) : null
      }
    >
      {rows.length === 0 ? (
        <EmptyState>
          Say &ldquo;Write parchi&rdquo; or &ldquo;Prescription likho&rdquo; to start dictation
        </EmptyState>
      ) : (
        <>
          <div className="mb-2 flex justify-end">
            <label className="flex cursor-pointer items-center gap-2 rounded-full border border-line bg-paper px-3 py-1 text-sm font-semibold text-ink">
              <input
                type="checkbox"
                checked={showGeneric}
                onChange={(e) => onShowGenericChange(e.target.checked)}
                className="size-4 accent-teal-700"
              />
              {janAushadhiLabel(total)}
            </label>
          </div>
          <div className="relative overflow-x-auto">
            <table className="w-full min-w-[640px] text-left">
              <thead>
                <tr className="border-b border-line text-xs tracking-wider text-muted uppercase">
                  <th className="py-1.5 pr-2 pl-3 font-semibold">#</th>
                  <th className="py-1.5 pr-3 font-semibold">Branded</th>
                  {showGeneric ? (
                    <th className="py-1.5 pr-3 font-semibold">Jan Aushadhi generic</th>
                  ) : null}
                  <th className="py-1.5 pr-3 font-semibold">Dose</th>
                  <th className="py-1.5 font-semibold">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.flatMap((r) => {
                  const open = !locked && r.flags.length > 0 && !r.confirmed;
                  const pct = savePct(r);
                  const bar = open
                    ? "border-l-4 border-l-amber-500"
                    : "border-l-4 border-l-transparent";
                  const bg = open ? "bg-amber-50" : "";
                  const main = (
                    <tr
                      key={r.id}
                      className={`align-top ${bg} ${open ? "" : "border-b border-line"}`}
                    >
                      <td className={`py-3 pr-2 pl-2 text-lg font-bold tabular-nums ${bar}`}>
                        {r.line}
                      </td>
                      <td className="py-3 pr-3">
                        <p className="text-base font-bold text-ink">
                          {r.form} {r.brand}
                        </p>
                        <p className="text-sm text-muted">
                          {r.strengthMg !== null ? `${r.strengthMg} mg` : "strength n/a"}
                          {r.brandPriceInr !== null ? (
                            <span className="ml-2 font-semibold text-ink tabular-nums">
                              {inr(r.brandPriceInr)}
                            </span>
                          ) : null}
                        </p>
                        {r.source === "gemini" ? (
                          <span className="mt-1 inline-block rounded bg-teal-50 px-1.5 py-0.5 text-[11px] font-semibold text-teal-700">
                            <span aria-hidden="true">✦ </span>Gemini
                          </span>
                        ) : null}
                      </td>
                      {showGeneric ? (
                        <td className="py-3 pr-3">
                          {r.generic ? (
                            <>
                              <p className="text-base font-semibold text-ink">{r.generic}</p>
                              <p className="flex flex-wrap items-center gap-2 text-sm">
                                {r.genericPriceInr !== null ? (
                                  <span className="font-semibold text-ok-700 tabular-nums">
                                    {inr(r.genericPriceInr)}
                                  </span>
                                ) : null}
                                {pct !== null ? (
                                  <span className="rounded-full bg-ok-100 px-2 py-0.5 text-xs font-bold text-ok-700">
                                    Save {pct}%
                                  </span>
                                ) : null}
                              </p>
                            </>
                          ) : (
                            <span className="text-sm text-muted">—</span>
                          )}
                        </td>
                      ) : null}
                      <td className="py-3 pr-3">
                        <p className="text-base font-bold text-ink">
                          {r.frequency}{" "}
                          <span className="font-semibold tabular-nums">
                            ({SCHEDULE[r.frequency]})
                          </span>
                        </p>
                        <p className="text-sm text-muted">
                          {r.durationDays !== null ? `${r.durationDays} days` : "duration n/a"} ·{" "}
                          {MEAL[r.meal]}
                        </p>
                      </td>
                      <td className="py-3 pr-2 text-right">
                        {locked ? null : (
                          <button
                            type="button"
                            onClick={() => onDelete(r.line)}
                            aria-label={`Delete line ${r.line}`}
                            className="grid size-8 place-items-center rounded-md border border-line text-lg leading-none text-muted hover:bg-danger-50 hover:text-danger-700"
                          >
                            <span aria-hidden>×</span>
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                  const flagRows = open
                    ? r.flags.map((f, fi) => (
                        <tr
                          key={f.id}
                          className={`bg-amber-50 ${fi === r.flags.length - 1 ? "border-b border-amber-300" : ""}`}
                        >
                          <td aria-hidden="true" className="border-l-4 border-l-amber-500" />
                          <td colSpan={showGeneric ? 4 : 3} className="pr-2 pb-3">
                            <div
                              role="alert"
                              aria-label={`Safety flag for line ${r.line}`}
                              className="rounded-lg border border-amber-400 bg-amber-100 p-3"
                            >
                              <p className="flex gap-2 text-base font-bold text-amber-800">
                                <WarnIcon />
                                <span>{f.message}</span>
                              </p>
                              <div className="mt-2 flex flex-wrap gap-2">
                                {f.options.map((o, i) => (
                                  <button
                                    key={`${f.id}-${i}`}
                                    type="button"
                                    onClick={() => onResolve(f.id, i)}
                                    aria-label={`Line ${r.line}: ${optionLabel(o)}`}
                                    className="rounded-md border border-amber-600 bg-surface px-3 py-1.5 text-sm font-semibold text-amber-800 hover:bg-amber-200"
                                  >
                                    {optionLabel(o)}
                                  </button>
                                ))}
                              </div>
                            </div>
                          </td>
                        </tr>
                      ))
                    : [];
                  return [main, ...flagRows];
                })}
              </tbody>
            </table>
          </div>
          {showGeneric && total.saved > 0 ? (
            <p className="mt-3 inline-flex items-center rounded-full bg-ok-100 px-4 py-1.5 text-base font-bold text-ok-700">
              Save {inr(total.saved)} ({total.pct}%) with Jan Aushadhi
            </p>
          ) : null}
        </>
      )}
    </Section>
  );
}
