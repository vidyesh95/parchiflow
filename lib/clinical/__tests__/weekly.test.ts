import { describe, expect, it } from "vitest";
import regionalData from "@/data/regional.json";
import { buildFhirBundle, instructionFor, parseDictation, validateRows } from "@/lib/clinical";
import { FREQ_PER_DAY } from "@/lib/clinical/types";
import type { LangCode, PrescriptionRow } from "@/lib/clinical/types";
import { buildExplainPayload, decodeExplain, encodeExplain } from "@/lib/explain/codec";
import { composeExplain } from "@/lib/explain/compose";
import { FrequencySchema } from "@/lib/clinical/schemas";

const LANGS: LangCode[] = ["en-IN", "hi-IN", "mr-IN", "ta-IN", "te-IN", "kn-IN", "ml-IN", "gu-IN"];

function row(over: Partial<PrescriptionRow> = {}): PrescriptionRow {
  return {
    id: "r1",
    line: 1,
    drugId: "dolo-650",
    rawText: "",
    form: "Tab",
    brand: "Dolo 650",
    generic: null,
    strengthMg: 650,
    frequency: "WEEKLY",
    durationDays: 56,
    meal: "any",
    brandPriceInr: null,
    genericPriceInr: null,
    confidence: 1,
    source: "local",
    flags: [],
    confirmed: false,
    ...over,
  };
}

describe("WEEKLY frequency", () => {
  it.each([
    "Vitamin D3 60000 once a week for 8 weeks",
    "Vitamin D3 60000 weekly for 8 weeks",
    "Vitamin D3 60000 every week for 8 weeks",
    "Vitamin D3 60000 once weekly for 8 weeks",
    "Vitamin D3 60000 hafte mein ek baar 8 weeks",
    "Vitamin D3 60000 har hafte for 8 weeks",
  ])("%s -> WEEKLY, 56 days", (text) => {
    const r = parseDictation(text, "en-IN").rows[0];
    expect(r).toMatchObject({ frequency: "WEEKLY", durationDays: 56 });
  });

  it("known drugs too, and plain 'once' stays OD", () => {
    expect(parseDictation("Tab Dolo 650 once a week for 4 weeks", "en-IN").rows[0]).toMatchObject({
      frequency: "WEEKLY",
      durationDays: 28,
    });
    expect(parseDictation("Tab Dolo 650 once daily for 4 weeks", "en-IN").rows[0]?.frequency).toBe(
      "OD",
    );
    expect(parseDictation("Tab Dolo 650 once for 4 days", "en-IN").rows[0]?.frequency).toBe("OD");
  });

  it("daily-dose math uses 1/7: no false overdose, real overdose still caught", () => {
    expect(FREQ_PER_DAY.WEEKLY).toBeCloseTo(1 / 7);
    // 7000 mg paracetamol once a week = 1000 mg/day; the same dose daily is an overdose.
    const weekly = validateRows(
      [row({ drugId: "dolo-650", brand: "Dolo 650", strengthMg: 7000 })],
      { age: 40 },
    );
    const daily = validateRows(
      [row({ drugId: "dolo-650", brand: "Dolo 650", strengthMg: 7000, frequency: "OD" })],
      { age: 40 },
    );
    expect(daily[0]?.flags.map((f) => f.kind)).toContain("overdose");
    expect(weekly[0]?.flags.map((f) => f.kind)).not.toContain("overdose");
    // a weekly row is not an overdose just because it is spoken as weekly
    expect(validateRows([row()], { age: 40 })[0]?.flags).toEqual([]);
  });

  it("Vitamin D3 line parsed in dictation keeps WEEKLY on the row", () => {
    const parsed = parseDictation("Vitamin D3 60000 once a week for 8 weeks", "en-IN").rows[0];
    expect(parsed?.frequency).not.toBe("OD");
  });

  it("schema, FHIR and regional text accept it", () => {
    expect(FrequencySchema.parse("WEEKLY")).toBe("WEEKLY");
    const bundle = JSON.stringify(
      buildFhirBundle({
        patient: { name: "T", age: 40, sex: "M", abhaId: null, phone: null, lang: "en-IN" },
        rows: [row()],
        labs: [],
        symptoms: [],
        diagnosis: null,
        committedAt: 1_700_000_000_000,
        doctorName: "Dr T",
        clinicName: "Clinic",
      }),
    );
    expect(bundle).toContain('"periodUnit":"wk"');
    expect(bundle).toContain("once a week");
  });

  it.each(LANGS)("regional instruction exists in %s", (lang) => {
    const freq = (regionalData as unknown as { frequency: Record<string, Record<string, string>> })
      .frequency.WEEKLY;
    expect(freq?.[lang]?.length).toBeGreaterThan(0);
    const text = instructionFor(row(), lang).text;
    expect(text).toContain(freq?.[lang] ?? "MISSING");
  });
});

describe("explain codec with WEEKLY", () => {
  it("round-trips WEEKLY and still decodes old links", () => {
    const p = {
      protocolId: null,
      lang: "en" as const,
      meds: [{ id: "dolo-650", freq: "WEEKLY" as const, days: 56, meal: "an" as const }],
    };
    expect(decodeExplain(encodeExplain(p))).toEqual(p);
    const old =
      "l=hi&m=dolo-650:tds:5:af,pan-40:od:5:bf,ors-electral:qid:3:an,azithral-500:hs:3:es,dolo-650:sos::an,dolo-650:stat::an";
    const decoded = decodeExplain(old);
    expect(decoded?.meds.map((m) => m.freq)).toEqual(["TDS", "OD", "QID", "HS", "SOS", "STAT"]);
  });

  it("builds and composes a WEEKLY med in every language", () => {
    for (const lang of ["hi", "mr", "en", "ta", "gu", "te", "kn", "ml"] as const) {
      const payload = buildExplainPayload({ rows: [row()], patientLang: "en-IN" });
      expect(payload.meds[0]?.freq).toBe("WEEKLY");
      const composed = composeExplain({ ...payload, lang });
      expect(composed.meds[0]?.schedule.length).toBeGreaterThan(0);
    }
  });
});
