/** Throughput KPI: pure math over completed consults. No DOM, no storage. */

export interface ConsultLog {
  /** Epoch ms when the consult started (consultStartedAt). */
  startedAt: number;
  /** Epoch ms when the parchi was committed. */
  committedAt: number;
  /** Simulator demo consult: counted as a patient, never used for pace or revenue. */
  simulated?: boolean;
}

export interface KpiSettings {
  /** Consultation fee in INR. */
  feeInr: number;
  /** Minutes per patient without ParchiFlow. */
  baselineMin: number;
  /** OPD hours per day. */
  opdHours: number;
  /** Working days per month. */
  workDaysPerMonth: number;
}

export interface KpiResult {
  /** Consults committed on the given day (all logs passed in, demos included). */
  patients: number;
  /** How many of `patients` were simulator demos (excluded from every metric below). */
  simulated: number;
  /** Mean consult length in minutes over valid consults; null when none. */
  avgMin: number | null;
  /** Extra patients per day at the measured pace vs the baseline; null when no valid consults. */
  extraPerDay: number | null;
  /** Extra revenue per month in INR; null when no valid consults. */
  extraInrPerMonth: number | null;
}

export const DEFAULT_KPI_SETTINGS: KpiSettings = {
  feeInr: 300,
  baselineMin: 6,
  opdHours: 4,
  workDaysPerMonth: 26,
};

/** Durations below/above these are treated as mis-taps or abandoned consults. */
const MIN_VALID_MIN = 0.2;
const MAX_VALID_MIN = 60;

const MS_PER_MIN = 60_000;

/** True when `ts` falls on the same local calendar date as `now`. */
export function isToday(ts: number, now: number): boolean {
  const a = new Date(ts);
  const b = new Date(now);
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

export function computeKpi(logs: ConsultLog[], settings: KpiSettings): KpiResult {
  const durations: number[] = [];
  for (const log of logs) {
    if (log.simulated) continue;
    const min = (log.committedAt - log.startedAt) / MS_PER_MIN;
    if (Number.isFinite(min) && min >= MIN_VALID_MIN && min <= MAX_VALID_MIN) {
      durations.push(min);
    }
  }

  const patients = logs.length;
  const simulated = logs.filter((l) => l.simulated).length;
  if (durations.length === 0) {
    return { patients, simulated, avgMin: null, extraPerDay: null, extraInrPerMonth: null };
  }

  const avgMin = durations.reduce((sum, d) => sum + d, 0) / durations.length;
  const opdMin = settings.opdHours * 60;
  const capacityWith = opdMin / avgMin;
  const capacityBase = opdMin / settings.baselineMin;
  // Small epsilon guards float noise (e.g. 19.9999999 for an exact 20).
  const extraPerDay = Math.max(0, Math.floor(capacityWith - capacityBase + 1e-9));
  const extraInrPerMonth = extraPerDay * settings.feeInr * settings.workDaysPerMonth;

  return { patients, simulated, avgMin, extraPerDay, extraInrPerMonth };
}
