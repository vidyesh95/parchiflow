import type { FrequencyCode } from "./types";

const PATTERN: Record<FrequencyCode, string> = {
  OD: "1-0-0",
  BD: "1-0-1",
  TDS: "1-1-1",
  QID: "1-1-1-1",
  HS: "0-0-1",
  SOS: "SOS",
  STAT: "STAT",
  WEEKLY: "Weekly",
};

/** Morning-noon-night style dosage pattern printed in the case paper's Dosage column. */
export function dosagePattern(freq: FrequencyCode): string {
  return PATTERN[freq];
}
