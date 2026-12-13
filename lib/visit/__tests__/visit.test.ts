import { describe, expect, it } from "vitest";
import { createInitialState } from "@/lib/workflow/initial";
import type { LabTest, PatientInfo, PrescriptionRow, SymptomChip } from "@/lib/clinical/types";
import type { WorkflowState } from "@/lib/workflow/types";
import {
  decodeVisit,
  encodeVisit,
  previousVisitFromState,
  visitCodeFromVisit,
  VISIT_PREFIX,
} from "../codec";
import { uhidFor, visitNoFor } from "../ids";
import type { PreviousVisit } from "../types";

const START = new Date(2026, 11, 12, 22, 30, 15).getTime();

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

function chip(term: string, over: Partial<SymptomChip> = {}): SymptomChip {
  return {
    id: `s-${term}`,
    key: term,
    term,
    source: term,
    negated: false,
    firstSeenTs: START,
    ...over,
  };
}

const lab = (name: string): LabTest => ({ id: `l-${name}`, name, rawText: name });

function fiveMedState(): WorkflowState {
  return {
    ...createInitialState(),
    stage: "COMMITTED",
    consultStartedAt: START,
    committedAt: START + 600_000,
    patient: {
      name: "Rahul Deshmukh",
      age: 34,
      sex: "M",
      abhaId: null,
      phone: null,
      weightKg: 70,
      lang: "mr-IN",
    },
    diagnosis: "Dengue Fever (suspected)",
    symptoms: [
      chip("High-grade fever", { durationDays: 3 }),
      chip("Headache", { durationDays: 2 }),
      chip("Body ache"),
      chip("Cough", { negated: true }),
    ],
    rows: [
      row("dolo-650"),
      row("pan-40", { frequency: "OD", meal: "before_food" }),
      row("azithral-500", { frequency: "OD", durationDays: 3 }),
      row("crocin-500", { frequency: "SOS", durationDays: null, meal: "any" }),
      row("augmentin-625", { frequency: "BD", durationDays: 7 }),
      row(null),
    ],
    labs: [lab("CBC"), lab("Dengue NS1 Antigen")],
  };
}

describe("visitNoFor", () => {
  it("formats local time as 12 digits", () => {
    expect(visitNoFor(START)).toBe("261212223015");
  });
  it("is an em dash when missing", () => {
    expect(visitNoFor(null)).toBe("—");
    expect(visitNoFor(undefined)).toBe("—");
  });
});

describe("uhidFor", () => {
  const p: PatientInfo = {
    name: " Rahul Deshmukh ",
    age: 34,
    sex: "M",
    abhaId: "91-1",
    phone: null,
    lang: "en-IN",
  };
  it("is deterministic, PF + 10 digits", () => {
    expect(uhidFor(p)).toMatch(/^PF\d{10}$/);
    expect(uhidFor({ ...p })).toBe(uhidFor(p));
    expect(uhidFor({ ...p, name: "rahul deshmukh" })).toBe(uhidFor(p));
  });
  it("differs for a different patient", () => {
    expect(uhidFor({ ...p, name: "Sita Patil" })).not.toBe(uhidFor(p));
  });
  it("respects patient.uhid", () => {
    expect(uhidFor({ ...p, uhid: "PF0000000042" })).toBe("PF0000000042");
  });
});

describe("visit code", () => {
  const state = fiveMedState();
  const code = encodeVisit({ state, recordHash: "ABCDEF0123456789", icd10: "A90" });

  it("round-trips state -> code -> PreviousVisit", () => {
    const expected: PreviousVisit = {
      visitNo: "261212223015",
      date: new Date(START).toISOString(),
      uhid: uhidFor(state.patient),
      name: "Rahul Deshmukh",
      age: 34,
      sex: "M",
      weightKg: 70,
      lang: "mr-IN",
      diagnosis: "Dengue Fever (suspected)",
      icd10: "A90",
      complaints: [
        { term: "High-grade fever", days: 3 },
        { term: "Headache", days: 2 },
        { term: "Body ache" },
      ],
      meds: [
        { drugId: "dolo-650", frequency: "TDS", durationDays: 5, meal: "after_food" },
        { drugId: "pan-40", frequency: "OD", durationDays: 5, meal: "before_food" },
        { drugId: "azithral-500", frequency: "OD", durationDays: 3, meal: "after_food" },
        { drugId: "crocin-500", frequency: "SOS", durationDays: null, meal: "any" },
        { drugId: "augmentin-625", frequency: "BD", durationDays: 7, meal: "after_food" },
      ],
      labs: ["CBC", "Dengue NS1 Antigen"],
      recordHash8: "abcdef01",
    };
    expect(previousVisitFromState({ state, recordHash: "ABCDEF0123456789", icd10: "A90" })).toEqual(
      expected,
    );
    expect(decodeVisit(code)).toEqual(expected);
    expect(decodeVisit(visitCodeFromVisit(expected))).toEqual(expected);
  });

  it("round-trips non-ASCII and separator characters in text fields", () => {
    const v = decodeVisit(code) as PreviousVisit;
    const tricky: PreviousVisit = {
      ...v,
      name: "राहुल | O'Neil, Jr.:+%",
      complaints: [{ term: "पेट दर्द, a|b:c", days: 4 }],
      labs: ["Lab, one|two"],
      diagnosis: undefined,
      icd10: undefined,
    };
    delete tricky.diagnosis;
    delete tricky.icd10;
    expect(decodeVisit(visitCodeFromVisit(tricky))).toEqual(tricky);
  });

  it("fits in 230 bytes with the prefix (5 meds, 3 complaints, diagnosis, 2 labs)", () => {
    const bytes = new TextEncoder().encode(code).length;
    expect(code.startsWith(VISIT_PREFIX)).toBe(true);
    expect(bytes).toBeLessThanOrEqual(230);
  });

  it("returns an empty code when the state has no timestamp", () => {
    expect(encodeVisit({ state: createInitialState() })).toBe("");
  });

  it("tolerates whitespace and scanner line endings", () => {
    const expected = decodeVisit(code);
    expect(expected).not.toBeNull();
    for (const s of [`${code}\r\n`, `${code}\n`, `${code}\t`, `  ${code}  \r\n`, `\n${code}`]) {
      expect(decodeVisit(s)).toEqual(expected);
    }
  });

  it("rejects garbage, wrong prefix and truncated codes without throwing", () => {
    expect(decodeVisit(null)).toBeNull();
    expect(decodeVisit(undefined)).toBeNull();
    expect(decodeVisit("")).toBeNull();
    expect(decodeVisit("hello world")).toBeNull();
    expect(decodeVisit(code.replace("PFV1.", "PFV0."))).toBeNull();
    expect(decodeVisit(code.replace("PFV1.", "pfv1."))).toBeNull();
    expect(decodeVisit(code.slice(VISIT_PREFIX.length))).toBeNull();
    expect(decodeVisit("PFV1.")).toBeNull();
    expect(decodeVisit(code.slice(0, 60))).toBeNull();
    expect(decodeVisit(code.slice(0, code.lastIndexOf("|")))).toBeNull();
    expect(decodeVisit(code.slice(0, code.indexOf("|", code.indexOf("|") + 1)))).toBeNull();
    expect(decodeVisit(`${code}|extra`)).toBeNull();
    expect(decodeVisit(`PFV1.${"%E0%A4%A|".repeat(13)}x`)).toBeNull();
  });

  it("rejects malformed fields and unknown codes", () => {
    const f = code.slice(VISIT_PREFIX.length).split("|");
    const mk = (i: number, v: string) => {
      const g = [...f];
      g[i] = v;
      return VISIT_PREFIX + g.join("|");
    };
    expect(decodeVisit(mk(0, "!!"))).toBeNull(); // timestamp
    expect(decodeVisit(mk(0, "0"))).toBeNull(); // before 2000
    expect(decodeVisit(mk(1, "A-B"))).toBeNull(); // uhid
    expect(decodeVisit(mk(3, "121M2"))).toBeNull(); // age > 120
    expect(decodeVisit(mk(3, "34Q2"))).toBeNull(); // sex
    expect(decodeVisit(mk(3, "34M"))).toBeNull(); // no language
    expect(decodeVisit(mk(3, "34M2abc"))).toBeNull(); // weight
    expect(decodeVisit(mk(9, "zzzz"))).toBeNull(); // hash
    expect(decodeVisit(mk(7, "dolo-650:xx:5:af"))).toBeNull(); // unknown freq
    expect(decodeVisit(mk(7, "dolo-650:tds:5:zz"))).toBeNull(); // unknown meal
    expect(decodeVisit(mk(7, "dolo-650:tds:5x:af"))).toBeNull(); // malformed days
    expect(decodeVisit(mk(6, "Fever:x"))).toBeNull(); // malformed complaint days
  });

  it("reads an unknown language index as en-IN", () => {
    const f = code.slice(VISIT_PREFIX.length).split("|");
    f[3] = "34M970";
    expect(decodeVisit(VISIT_PREFIX + f.join("|"))?.lang).toBe("en-IN");
  });

  it("keeps a custom (non PF+10 digits) uhid", () => {
    const v = decodeVisit(code) as PreviousVisit;
    for (const uhid of ["MRN-0042/B", "PF9999999999", "PF0000000042"]) {
      expect(decodeVisit(visitCodeFromVisit({ ...v, uhid }))?.uhid).toBe(uhid);
    }
  });

  it("drops meds whose drug id is unknown", () => {
    const f = code.slice(VISIT_PREFIX.length).split("|");
    f[7] = `nope-999:od:3:af,${f[7]}`;
    const v = decodeVisit(VISIT_PREFIX + f.join("|"));
    expect(v?.meds.map((m) => m.drugId)).toEqual([
      "dolo-650",
      "pan-40",
      "azithral-500",
      "crocin-500",
      "augmentin-625",
    ]);
  });

  it("caps lengths and counts", () => {
    const base = decodeVisit(code) as PreviousVisit;
    const big: PreviousVisit = {
      ...base,
      name: "N".repeat(60),
      diagnosis: "D".repeat(120),
      complaints: Array.from({ length: 20 }, (_, i) => ({ term: `T${i}`.padEnd(60, "x") })),
      meds: Array.from({ length: 20 }, () => base.meds[0]),
      labs: Array.from({ length: 20 }, (_, i) => `Lab${i}`),
    };
    // Cap on decode even if an encoder did not cap: hand-build the raw code.
    const f = visitCodeFromVisit(base).slice(VISIT_PREFIX.length).split("|");
    f[2] = "N".repeat(60);
    f[4] = "D".repeat(120);
    f[6] = Array.from({ length: 20 }, (_, i) => `T${i}${"x".repeat(60)}`).join(",");
    f[7] = Array.from({ length: 20 }, () => "dolo-650:od:3:af").join(",");
    f[8] = Array.from({ length: 20 }, (_, i) => `Lab${i}`).join(",");
    const v = decodeVisit(VISIT_PREFIX + f.join("|")) as PreviousVisit;
    expect(v.name).toHaveLength(40);
    expect(v.diagnosis).toHaveLength(80);
    expect(v.complaints).toHaveLength(12);
    expect(v.complaints[0].term).toHaveLength(40);
    expect(v.meds).toHaveLength(12);
    expect(v.labs).toHaveLength(12);
    // The encoder caps too.
    const w = decodeVisit(visitCodeFromVisit(big)) as PreviousVisit;
    expect(w.meds).toHaveLength(12);
    expect(w.name).toHaveLength(40);
  });
});
