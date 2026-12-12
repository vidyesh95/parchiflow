import type { PreviousVisit } from "./types";
import { visitNoFor } from "./ids";

/**
 * Fictional demo follow-up paper (the app's toddler preset): a 1-year-old, 11 kg, seen for a cold two days
 * before the finale. Repeating it today must trip the under-2 cough / cold advisory (SAFETY_HOLD).
 * Encoded into public/samples/visit-qr.png by `pnpm sample:visit`.
 */
const WHEN = "2026-12-10T10:17:00+05:30";

export const SAMPLE_VISIT: PreviousVisit = {
  visitNo: visitNoFor(Date.parse(WHEN)),
  date: new Date(WHEN).toISOString(),
  uhid: "PF0123456789",
  name: "Aarav Joshi",
  age: 1,
  sex: "M",
  weightKg: 11,
  lang: "mr-IN",
  diagnosis: "Common cold",
  icd10: "J00",
  complaints: [
    { term: "Running nose", days: 2 },
    { term: "Cough", days: 2 },
  ],
  meds: [
    { drugId: "cpm-phenylephrine-drops", frequency: "TDS", durationDays: 3, meal: "after_food" },
  ],
  labs: [],
};
