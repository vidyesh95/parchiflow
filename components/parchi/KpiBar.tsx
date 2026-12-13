"use client";

import { useState } from "react";
import type { Stage } from "@/lib/workflow/types";
import type { KpiSettings } from "@/lib/throughput/kpi";
import { useThroughput } from "@/hooks/useThroughput";

const inrFormat = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 0,
});

function formatTimer(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const mm = String(Math.floor(total / 60)).padStart(2, "0");
  const ss = String(total % 60).padStart(2, "0");
  return `${mm}:${ss}`;
}

interface KpiBarProps {
  stage: Stage;
  consultStartedAt: number | null;
  committedAt: number | null;
  /** The current consult is a simulator demo (recorded, but excluded from pace and revenue). */
  simulated?: boolean;
}

interface FieldDef {
  key: keyof KpiSettings;
  label: string;
  step: number;
  min: number;
  max?: number;
  valid: (n: number) => boolean;
}

const FIELDS: FieldDef[] = [
  { key: "feeInr", label: "Fee ₹ per consult", step: 10, min: 1, valid: (n) => n > 0 },
  {
    key: "baselineMin",
    label: "Minutes per patient without ParchiFlow",
    step: 0.5,
    min: 0.5,
    valid: (n) => n > 0,
  },
  {
    key: "opdHours",
    label: "OPD hours per day",
    step: 0.5,
    min: 0.5,
    max: 24,
    valid: (n) => n > 0 && n <= 24,
  },
  {
    key: "workDaysPerMonth",
    label: "Work days per month",
    step: 1,
    min: 1,
    max: 31,
    valid: (n) => n >= 1 && n <= 31,
  },
];

export function KpiBar({ stage, consultStartedAt, committedAt, simulated = false }: KpiBarProps) {
  const { consultElapsedMs, kpi, settings, updateSettings } = useThroughput({
    stage,
    consultStartedAt,
    committedAt,
    simulated,
  });
  // Only simulator demos so far: a 1-minute scripted consult would project absurd pace/revenue.
  const demoOnly = kpi.simulated > 0 && kpi.avgMin === null;
  const demoNote =
    "Simulator demos count as patients but not toward pace or revenue. Run a live consult to measure.";
  const [open, setOpen] = useState(false);

  const timer = consultElapsedMs === null ? "00:00" : formatTimer(consultElapsedMs);
  const avg = kpi.avgMin === null ? "—" : `${kpi.avgMin.toFixed(1)}m`;
  const extraDay = kpi.extraPerDay === null ? "+—" : `+${kpi.extraPerDay}`;
  const extraInr = kpi.extraInrPerMonth === null ? "₹—" : inrFormat.format(kpi.extraInrPerMonth);
  const formula =
    "Extra/month = (patients/day with ParchiFlow − patients/day without) × fee × work days; patients/day = OPD hours × 60 ÷ minutes per patient.";

  return (
    <div className="border-b border-line bg-paper">
      <div className="mx-auto flex max-w-[1600px] flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2 text-sm md:px-6">
        <span
          className="font-semibold text-ink tabular-nums"
          aria-label="This consult elapsed time"
        >
          ⏱ {timer}
          <span className="font-normal text-muted"> this consult</span>
        </span>
        <span aria-hidden className="text-line">
          ·
        </span>
        <span className="text-ink">
          Today: <span className="font-semibold tabular-nums">{kpi.patients}</span>{" "}
          {kpi.patients === 1 ? "patient" : "patients"}
          {kpi.simulated > 0 && (
            <span className="text-muted" title={demoNote}>
              {" "}
              ({kpi.simulated} demo)
            </span>
          )}
        </span>
        <span aria-hidden className="text-line">
          ·
        </span>
        {demoOnly ? (
          <span className="flex items-center gap-2 text-muted" title={demoNote}>
            <span className="rounded border border-line px-1.5 py-0.5 text-[11px] font-semibold tracking-wider uppercase">
              Demo
            </span>
            Pace &amp; ₹ impact: from live consults only
          </span>
        ) : (
          <>
            <span className="text-ink">
              avg <span className="font-semibold tabular-nums">{avg}</span>
            </span>
            <span aria-hidden className="text-line">
              ·
            </span>
            <span className="font-semibold text-teal-700 tabular-nums">{extraDay}/day</span>
            <span aria-hidden className="text-line">
              ·
            </span>
            <span className="font-bold text-ok-700 tabular-nums" title={formula}>
              {extraInr}/mo extra
            </span>
          </>
        )}

        <div className="relative ml-auto">
          <button
            type="button"
            aria-label="KPI settings"
            aria-expanded={open}
            onClick={() => setOpen((v) => !v)}
            className="rounded-md border border-line bg-surface px-2 py-0.5 text-sm text-ink hover:bg-teal-50"
          >
            ⚙
          </button>
          {open ? (
            <div
              // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- native <dialog> is display:none until opened and has its own default styling/positioning; this is a custom popover
              role="dialog"
              aria-label="Throughput settings"
              className="absolute right-0 z-20 mt-2 flex w-72 flex-col gap-3 rounded-xl border border-line bg-surface p-4 shadow-lg"
            >
              {FIELDS.map((f) => (
                <label key={f.key} className="flex flex-col gap-1 text-xs font-semibold text-muted">
                  {f.label}
                  <input
                    type="number"
                    defaultValue={settings[f.key]}
                    min={f.min}
                    max={f.max}
                    step={f.step}
                    onChange={(e) => {
                      const n = e.target.valueAsNumber;
                      if (Number.isFinite(n) && f.valid(n)) updateSettings({ [f.key]: n });
                    }}
                    className="rounded-md border border-line bg-paper px-2 py-1 text-sm font-normal text-ink tabular-nums"
                  />
                </label>
              ))}
              <p className="text-[11px] leading-snug text-muted">{formula}</p>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="self-end rounded-md border border-teal-700 bg-surface px-3 py-1 text-xs font-semibold text-teal-700 hover:bg-teal-50"
              >
                Done
              </button>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
