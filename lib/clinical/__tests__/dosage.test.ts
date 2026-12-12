import { describe, expect, it } from "vitest";
import { dosagePattern } from "@/lib/clinical/dosage";
import type { FrequencyCode } from "@/lib/clinical/types";

describe("dosagePattern", () => {
  const cases: Array<[FrequencyCode, string]> = [
    ["OD", "1-0-0"],
    ["BD", "1-0-1"],
    ["TDS", "1-1-1"],
    ["QID", "1-1-1-1"],
    ["HS", "0-0-1"],
    ["SOS", "SOS"],
    ["STAT", "STAT"],
    ["WEEKLY", "Weekly"],
  ];
  it.each(cases)("%s -> %s", (freq, expected) => {
    expect(dosagePattern(freq)).toBe(expected);
  });
});
