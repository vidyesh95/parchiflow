import { describe, expect, it } from "vitest";
import { DEFAULT_KPI_SETTINGS, computeKpi, isToday, type ConsultLog } from "@/lib/throughput/kpi";

const MIN = 60_000;
const log = (minutes: number, startedAt = 1_000_000): ConsultLog => ({
  startedAt,
  committedAt: startedAt + minutes * MIN,
});

describe("computeKpi", () => {
  it("returns nulls for zero consults", () => {
    expect(computeKpi([], DEFAULT_KPI_SETTINGS)).toEqual({
      patients: 0,
      simulated: 0,
      avgMin: null,
      extraPerDay: null,
      extraInrPerMonth: null,
    });
  });

  it("computes avg, extra per day and INR per month for 3 and 5 minute consults", () => {
    const r = computeKpi([log(3), log(5)], DEFAULT_KPI_SETTINGS);
    expect(r.patients).toBe(2);
    expect(r.avgMin).toBeCloseTo(4, 9);
    // 4h = 240 min: 240/4 = 60 with ParchiFlow, 240/6 = 40 without -> +20/day
    expect(r.extraPerDay).toBe(20);
    expect(r.extraInrPerMonth).toBe(156_000);
  });

  it("ignores outliers below 0.2 min and above 60 min when averaging", () => {
    const r = computeKpi([log(3), log(5), log(0.05), log(90)], DEFAULT_KPI_SETTINGS);
    expect(r.patients).toBe(4);
    expect(r.avgMin).toBeCloseTo(4, 9);
    expect(r.extraPerDay).toBe(20);
  });

  it("returns nulls for the metrics when every consult is an outlier", () => {
    const r = computeKpi([log(0.01), log(120)], DEFAULT_KPI_SETTINGS);
    expect(r).toEqual({
      patients: 2,
      simulated: 0,
      avgMin: null,
      extraPerDay: null,
      extraInrPerMonth: null,
    });
  });

  it("never returns negative extra capacity when ParchiFlow is slower than baseline", () => {
    const r = computeKpi([log(10)], DEFAULT_KPI_SETTINGS);
    expect(r.avgMin).toBeCloseTo(10, 9);
    expect(r.extraPerDay).toBe(0);
    expect(r.extraInrPerMonth).toBe(0);
  });
});

describe("computeKpi with simulator demos", () => {
  const demo = (minutes: number): ConsultLog => ({ ...log(minutes), simulated: true });

  it("counts demos as patients but never projects pace or revenue from them", () => {
    const r = computeKpi([demo(0.9), demo(0.8)], DEFAULT_KPI_SETTINGS);
    expect(r).toEqual({
      patients: 2,
      simulated: 2,
      avgMin: null,
      extraPerDay: null,
      extraInrPerMonth: null,
    });
  });

  it("uses only live consults when both are present", () => {
    const r = computeKpi([log(3), demo(0.5), log(5)], DEFAULT_KPI_SETTINGS);
    expect(r.patients).toBe(3);
    expect(r.simulated).toBe(1);
    expect(r.avgMin).toBeCloseTo(4, 9);
    expect(r.extraPerDay).toBe(20);
  });
});

describe("isToday", () => {
  it("compares local calendar dates", () => {
    const now = new Date(2026, 11, 10, 15, 0).getTime();
    expect(isToday(new Date(2026, 11, 10, 0, 5).getTime(), now)).toBe(true);
    expect(isToday(new Date(2026, 11, 9, 23, 59).getTime(), now)).toBe(false);
  });
});
