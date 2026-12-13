import { describe, expect, it } from "vitest";
import { detectCommand } from "@/lib/clinical/commands";

const CTXS = [
  {},
  { stage: "LISTENING", symptomCount: 1 },
  { stage: "REVIEW", itemCount: 2 },
] as const;

describe("repeat_previous command", () => {
  it.each([
    "repeat previous medicines",
    "repeat last medicine",
    "repeat old prescription",
    "Repeat the last treatment.",
    "repeat previous rx",
    "repeat same medicines",
    "same medicines as last time",
    "same medicines as before",
    "continue the same treatment",
    "continue same medicines",
    "ok repeat last prescription please",
    "wahi dawai",
    "Same dawai",
    "pichli dawai repeat",
    "pichli dawai chalu",
    "pichli dawai continue",
    "tich aushadhe",
    "tech aushadh",
    "तीच औषधे",
  ])("matches %s", (text) => {
    for (const ctx of CTXS) expect(detectCommand(text, ctx)?.type).toBe("repeat_previous");
  });

  it.each([
    "repeat CBC after 3 days",
    "repeat the dose if fever comes back",
    "same complaint since 3 days",
    "tab dolo 650 tds, repeat after 6 hours",
    "continue paracetamol",
    "repeat",
    "same",
    "the patient says the same medicines did not help at all last time",
  ])("does not match %s", (text) => {
    for (const ctx of CTXS) expect(detectCommand(text, ctx)?.type).not.toBe("repeat_previous");
  });
});
