import { describe, expect, it } from "vitest";
import { stripEchoPrefixOf } from "@/lib/audio/tts";
import { parseDictation } from "@/lib/clinical/rx-parser";

describe("stripEchoPrefixOf: prompt + reply merged into one final", () => {
  it("keeps the doctor's command after our own prompt", () => {
    expect(stripEchoPrefixOf("Listening doctor new patient", "Listening, doctor.")).toBe(
      "new patient",
    );
    expect(
      stripEchoPrefixOf(
        "prescription ready for your review doctor done parchi",
        "Prescription ready for your review, doctor.",
      ),
    ).toBe("done parchi");
    // Chrome caught only the tail of a long prompt.
    expect(
      stripEchoPrefixOf(
        "for your review doctor done parchi",
        "Prescription ready for your review, doctor.",
      ),
    ).toBe("done parchi");
  });

  it("never cuts a real reply that repeats part of the question", () => {
    const q = "Doctor, I may have misheard line 2. Did you mean Dolo 650?";
    expect(stripEchoPrefixOf("Dolo 650 TDS for 5 days", q)).toBeNull();
    expect(stripEchoPrefixOf("Dolo 650", q)).toBeNull();
    expect(stripEchoPrefixOf("Yes, Dolo 650", q)).toBeNull();
    expect(stripEchoPrefixOf("Doctor, mala taap aahe", "Listening, doctor.")).toBeNull();
    expect(
      stripEchoPrefixOf("Azithromycin", "Doctor, did you mean Azithromycin 500mg or Erythromycin?"),
    ).toBeNull();
  });

  it("never cuts replies that echo the middle of a prompt (review findings)", () => {
    const lasa = "Doctor, did you mean Azithromycin 500mg or Erythromycin?";
    expect(stripEchoPrefixOf("Azithromycin 500mg or Erythromycin 250 OD", lasa)).toBeNull();
    expect(stripEchoPrefixOf("Azithromycin 500mg OD for 3 days", lasa)).toBeNull();
    const allergy =
      "Doctor, Amoxicillin clavulanate conflicts with the recorded allergy. Shall I drop it from the prescription?";
    expect(
      stripEchoPrefixOf("Drop it from the prescription and add paracetamol", allergy),
    ).toBeNull();
    expect(stripEchoPrefixOf("Amoxicillin clavulanate 625mg BD", allergy)).toBeNull();
    expect(stripEchoPrefixOf("Ordered CBC and NS1", "Ordered.")).toBeNull();
  });

  it("leaves a pure echo for the echo filter (nothing left to keep)", () => {
    expect(stripEchoPrefixOf("Listening doctor", "Listening, doctor.")).toBeNull();
  });
});

describe("'Dollar 650' is Dolo 650, confirmed out loud", () => {
  it("parses to Dolo 650 with a misheard check", () => {
    const parse = parseDictation("Tab Dollar 650 TDS for 5 days after food", "en-IN");
    expect(parse.rows[0]?.drugId).toBe("dolo-650");
    expect(parse.rows[0]!.confidence).toBeLessThan(0.82);
  });
});
