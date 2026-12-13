import { describe, expect, it } from "vitest";
import { buildExplainPayload, decodeExplain, encodeExplain } from "@/lib/explain/codec";
import type { PrescriptionRow } from "@/lib/clinical/types";

function row(drugId: string | null, over: Partial<PrescriptionRow> = {}): PrescriptionRow {
  return {
    id: `r-${drugId}`,
    line: 1,
    drugId,
    rawText: "",
    form: "Tab",
    brand: drugId ?? "x",
    generic: null,
    strengthMg: null,
    frequency: "TDS",
    durationDays: 5,
    meal: "after_food",
    brandPriceInr: null,
    genericPriceInr: null,
    confidence: 1,
    source: "local",
    flags: [],
    confirmed: true,
    ...over,
  };
}

const ROWS = [
  row("dolo-650"),
  row("pan-40", { frequency: "OD", meal: "before_food" }),
  row("ors-electral", { frequency: "QID", durationDays: 3, meal: "any" }),
  row("azithral-500", { frequency: "OD", durationDays: 3, meal: "empty_stomach" }),
];

describe("explain codec", () => {
  it("builds the contract example fragment", () => {
    const p = buildExplainPayload({
      rows: ROWS.slice(0, 2),
      diagnosis: "Dengue Fever",
      differentials: [{ id: "dengue", name: "Dengue Fever" }],
      patientLang: "hi-IN",
    });
    expect(p.protocolId).toBe("dengue");
    expect(encodeExplain(p)).toBe("p=dengue&l=hi&m=dolo-650:tds:5:af,pan-40:od:5:bf");
  });

  it("round-trips", () => {
    const p = buildExplainPayload({
      rows: ROWS,
      differentials: [{ id: "dengue", name: "x" }],
      patientLang: "mr-IN",
    });
    expect(p.meds.length).toBe(4);
    expect(decodeExplain(encodeExplain(p))).toEqual(p);
    expect(decodeExplain(`#${encodeExplain(p)}`)).toEqual(p);
  });

  it("stays ASCII and under 180 bytes for 4 drugs", () => {
    const p = buildExplainPayload({ rows: ROWS, diagnosis: "Viral Pyrexia", patientLang: "ta-IN" });
    const s = encodeExplain(p);
    expect(s).toMatch(/^[\x20-\x7e]+$/);
    expect(new TextEncoder().encode(s).length).toBeLessThan(180);
  });

  it("falls back to the diagnosis text, then null, for protocolId", () => {
    expect(
      buildExplainPayload({ rows: [], diagnosis: "Acute Gastroenteritis", patientLang: "en-IN" })
        .protocolId,
    ).toBe("gastroenteritis");
    expect(
      buildExplainPayload({ rows: [], diagnosis: "Something else", patientLang: "en-IN" })
        .protocolId,
    ).toBeNull();
  });

  it("skips rows without a drugId and null days round-trip", () => {
    const p = buildExplainPayload({
      rows: [row(null), row("dolo-650", { frequency: "SOS", durationDays: null })],
      patientLang: "en-IN",
    });
    expect(p.meds).toEqual([{ id: "dolo-650", freq: "SOS", days: null, meal: "af" }]);
    expect(decodeExplain(encodeExplain(p))).toEqual(p);
  });

  it("returns null for garbage and never throws", () => {
    const garbage = [
      "",
      "#",
      "garbage",
      "l=xx",
      "%%%",
      "m=dolo-650:tds:5:af",
      "=&=",
      "l=hi&m=:::",
      null,
      undefined,
      42 as never,
    ];
    for (const g of garbage) expect(() => decodeExplain(g as never)).not.toThrow();
    for (const g of garbage.filter((x) => x !== "l=hi&m=:::")) {
      expect(decodeExplain(g as never)).toBeNull();
    }
    expect(decodeExplain("x".repeat(5000))).toBeNull();
    expect(decodeExplain("l=hi&m=:::")?.meds).toEqual([]);
  });

  it("drops unknown drug ids and rows with bad freq/meal/days", () => {
    const p = decodeExplain(
      "p=nope&l=hi&m=zzz-1:tds:5:af,dolo-650:xx:5:af,dolo-650:tds:5:zz,dolo-650:tds:abc:af,pan-40:od:5:bf",
    );
    expect(p).toEqual({
      protocolId: null,
      lang: "hi",
      meds: [{ id: "pan-40", freq: "OD", days: 5, meal: "bf" }],
    });
  });
});
