import { afterEach, describe, expect, it } from "vitest";
import { checkRateLimit, globalHourlyLimit, resetRateLimit } from "../rate-limit";

const saved = process.env.GEMINI_HOURLY_LIMIT;
afterEach(() => {
  if (saved === undefined) delete process.env.GEMINI_HOURLY_LIMIT;
  else process.env.GEMINI_HOURLY_LIMIT = saved;
  resetRateLimit();
});

describe("GEMINI_HOURLY_LIMIT", () => {
  it("defaults to 300 when unset or invalid", () => {
    delete process.env.GEMINI_HOURLY_LIMIT;
    expect(globalHourlyLimit()).toBe(300);
    process.env.GEMINI_HOURLY_LIMIT = "lots";
    expect(globalHourlyLimit()).toBe(300);
  });

  it("reads the value and clamps it to 50–5000", () => {
    process.env.GEMINI_HOURLY_LIMIT = " 1500 ";
    expect(globalHourlyLimit()).toBe(1500);
    process.env.GEMINI_HOURLY_LIMIT = "5";
    expect(globalHourlyLimit()).toBe(50);
    process.env.GEMINI_HOURLY_LIMIT = "999999";
    expect(globalHourlyLimit()).toBe(5000);
  });

  it("caps all callers together at the configured hourly limit", () => {
    process.env.GEMINI_HOURLY_LIMIT = "50";
    const now = 1_000_000;
    let allowed = 0;
    for (let i = 0; i < 80; i++) if (checkRateLimit(`ip-${i % 10}`, now + i)) allowed += 1;
    expect(allowed).toBe(50);
  });
});
