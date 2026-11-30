import type { PatientInfo } from "@/lib/clinical/types";
import { vitalsFor } from "@/lib/workflow/vitals";

/** Read-only compounder-desk intake vitals. Purely presentational. */
export function VitalsStrip({ patient }: { patient: PatientInfo }) {
  const v = vitalsFor(patient);
  const items: [string, string][] = [
    ["Token", `#${v.token}`],
    ["BP", v.bp ?? "—"],
    ["Ht", `${v.heightCm} cm`],
    ["Wt", `${v.weightKg} kg`],
    ["Temp", `${v.tempF.toFixed(1)}°F`],
  ];
  const febrile = v.tempF >= 100.4;
  return (
    <section
      aria-label="Compounder vitals (read-only)"
      className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-lg border border-line bg-paper px-3 py-1.5 text-sm"
    >
      <span className="text-xs font-semibold tracking-wider text-muted uppercase">
        Compounder vitals
      </span>
      {items.map(([k, val]) => (
        <span key={k} className="whitespace-nowrap">
          <span className="text-muted">{k} </span>
          <span
            className={`font-semibold tabular-nums ${k === "Temp" && febrile ? "text-danger-700" : "text-ink"}`}
          >
            {val}
          </span>
        </span>
      ))}
      <span className="ml-auto text-xs text-muted">read-only · intake desk</span>
    </section>
  );
}
