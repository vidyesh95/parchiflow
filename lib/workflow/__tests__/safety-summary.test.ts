import { describe, expect, it } from "vitest";
import { safetySummary } from "../safety-summary";

describe("safetySummary", () => {
  it("with no flags lists only the deterministic check", () => {
    const s = safetySummary({ stage: "DICTATING", announcedFlagIds: [] });
    expect(s).toEqual({
      lasaCleared: 0,
      doseIssuesCleared: 0,
      pedsVerified: 0,
      doctorConfirmed: false,
      items: ["Deterministic dose check passed"],
    });
  });

  it("maps each flag kind to its label and adds Doctor confirmed when committed", () => {
    const s = safetySummary({
      stage: "COMMITTED",
      announcedFlagIds: [
        "rx_1:lasa",
        "rx_2:overdose",
        "rx_3:peds_unverified",
        "rx_4:low_confidence",
        "rx_5:unknown_drug",
      ],
    });
    expect(s.lasaCleared).toBe(1);
    expect(s.doseIssuesCleared).toBe(1);
    expect(s.pedsVerified).toBe(1);
    expect(s.doctorConfirmed).toBe(true);
    expect(s.items).toEqual([
      "LASA cleared",
      "Dose verified",
      "Paediatric dose verified",
      "Drug identity confirmed",
      "Deterministic dose check passed",
      "Doctor confirmed",
    ]);
  });

  it("dedupes repeated ids and tolerates colons in row ids", () => {
    const s = safetySummary({
      stage: "COMMITTED",
      announcedFlagIds: ["a:b:lasa", "a:b:lasa", "x:lasa"],
    });
    expect(s.lasaCleared).toBe(2);
  });
});
