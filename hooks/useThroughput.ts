"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Stage } from "@/lib/workflow/types";
import {
  DEFAULT_KPI_SETTINGS,
  computeKpi,
  isToday,
  type ConsultLog,
  type KpiResult,
  type KpiSettings,
} from "@/lib/throughput/kpi";
import { useNow } from "@/hooks/useNow";

export const CONSULTS_KEY = "parchiflow.consults";
export const SETTINGS_KEY = "parchiflow.kpiSettings";
const MAX_LOGS = 200;

function readLogs(): ConsultLog[] {
  try {
    const raw = window.localStorage.getItem(CONSULTS_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (x): x is ConsultLog =>
        typeof x === "object" &&
        x !== null &&
        typeof (x as ConsultLog).startedAt === "number" &&
        typeof (x as ConsultLog).committedAt === "number" &&
        ((x as ConsultLog).simulated === undefined ||
          typeof (x as ConsultLog).simulated === "boolean"),
    );
  } catch {
    return [];
  }
}

function writeLogs(logs: ConsultLog[]): void {
  try {
    window.localStorage.setItem(CONSULTS_KEY, JSON.stringify(logs.slice(-MAX_LOGS)));
  } catch {
    // Storage full or disabled: the KPI simply stops accumulating.
  }
}

const pick = (v: unknown, fallback: number, ok: (n: number) => boolean) =>
  typeof v === "number" && Number.isFinite(v) && ok(v) ? v : fallback;

function readSettings(): KpiSettings {
  try {
    const raw = window.localStorage.getItem(SETTINGS_KEY);
    if (!raw) return DEFAULT_KPI_SETTINGS;
    const p = JSON.parse(raw) as Partial<KpiSettings>;
    return {
      feeInr: pick(p.feeInr, DEFAULT_KPI_SETTINGS.feeInr, (n) => n > 0),
      baselineMin: pick(p.baselineMin, DEFAULT_KPI_SETTINGS.baselineMin, (n) => n > 0),
      opdHours: pick(p.opdHours, DEFAULT_KPI_SETTINGS.opdHours, (n) => n > 0 && n <= 24),
      workDaysPerMonth: pick(
        p.workDaysPerMonth,
        DEFAULT_KPI_SETTINGS.workDaysPerMonth,
        (n) => n >= 1 && n <= 31,
      ),
    };
  } catch {
    return DEFAULT_KPI_SETTINGS;
  }
}

export interface ThroughputInput {
  stage: Stage;
  consultStartedAt: number | null;
  committedAt: number | null;
  /** The current consult came from a simulator demo. */
  simulated?: boolean;
}

export interface Throughput {
  /** Elapsed time of the current consult in ms; frozen at commit. Null before a consult starts. */
  consultElapsedMs: number | null;
  kpi: KpiResult;
  settings: KpiSettings;
  updateSettings: (patch: Partial<KpiSettings>) => void;
}

/**
 * Records each committed consult once (localStorage, SSR-safe) and derives the
 * day's throughput KPI plus the live per-consult timer. Storage is read only in effects.
 */
export function useThroughput({
  stage,
  consultStartedAt,
  committedAt,
  simulated = false,
}: ThroughputInput): Throughput {
  const [logs, setLogs] = useState<ConsultLog[]>([]);
  const [settings, setSettings] = useState<KpiSettings>(DEFAULT_KPI_SETTINGS);
  const lastRecorded = useRef<number | null>(null);

  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect -- reads localStorage after mount so SSR and first render stay consistent
    setLogs(readLogs());
    setSettings(readSettings());
  }, []);

  // One record per commit: keyed by committedAt so re-renders never double-count.
  useEffect(() => {
    if (committedAt === null || consultStartedAt === null) return;
    if (lastRecorded.current === committedAt) return;
    lastRecorded.current = committedAt;
    const entry: ConsultLog = simulated
      ? { startedAt: consultStartedAt, committedAt, simulated: true }
      : { startedAt: consultStartedAt, committedAt };
    const next = [...readLogs(), entry].slice(-MAX_LOGS);
    writeLogs(next);
    setLogs(next);
  }, [committedAt, consultStartedAt, simulated]);

  const live = consultStartedAt !== null && stage !== "IDLE" && stage !== "COMMITTED";
  const tickNow = useNow(1000, live);
  // Day rollover is minute-granular; a 30 s tick is plenty.
  const dayNow = useNow(30_000, true);

  let consultElapsedMs: number | null = null;
  if (consultStartedAt !== null) {
    if (stage === "COMMITTED" && committedAt !== null) {
      consultElapsedMs = committedAt - consultStartedAt;
    } else if (tickNow !== null) {
      consultElapsedMs = tickNow - consultStartedAt;
    }
  }

  const kpi = useMemo(() => {
    if (dayNow === null) return computeKpi([], settings);
    return computeKpi(
      logs.filter((l) => isToday(l.committedAt, dayNow)),
      settings,
    );
  }, [logs, settings, dayNow]);

  const updateSettings = useCallback((patch: Partial<KpiSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      try {
        window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
      } catch {
        // Ignore: settings stay in memory for this session.
      }
      return next;
    });
  }, []);

  return { consultElapsedMs, kpi, settings, updateSettings };
}
