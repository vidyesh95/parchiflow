import { describe, expect, it } from "vitest";
import contraData from "@/data/contraindications.json";
import type { ContraRule } from "@/lib/contracts";
import { getDrugById } from "@/lib/clinical/drug-matcher";
import { secondOpinion, type SecondOpinionInput } from "@/lib/clinical/second-opinion";
import type {
  Differential,
  LabTest,
  PrescriptionRow,
  SymptomChip,
  TranscriptLine,
} from "@/lib/clinical/types";

const DENGUE: Differential = { id: "dengue", name: "Dengue Fever", likelihood: "medium" };

function line(
  id: string,
  text: string,
  speaker: TranscriptLine["speaker"] = "patient",
  ts = 1,
): TranscriptLine {
  return { id, speaker, text, lang: "en-IN", ts };
}

function chip(key: string, source: string, extra: Partial<SymptomChip> = {}): SymptomChip {
  return { id: `s-${key}`, key, term: key, source, negated: false, firstSeenTs: 1, ...extra };
}

function row(n: number, drugId: string, rawText = drugId): PrescriptionRow {
  const d = getDrugById(drugId);
  if (!d) throw new Error(`unknown drug ${drugId}`);
  return {
    id: `r${n}`,
    line: n,
    drugId,
    rawText,
    form: d.form,
    brand: d.brand,
    generic: d.generic,
    strengthMg: d.strengthMg,
    frequency: "TDS",
    durationDays: 5,
    meal: "after_food",
    brandPriceInr: null,
    genericPriceInr: null,
    confidence: 1,
    source: "local",
    flags: [],
    confirmed: false,
  };
}

const lab = (name: string): LabTest => ({ id: `l-${name}`, name, rawText: name });

function input(over: Partial<SecondOpinionInput> = {}): SecondOpinionInput {
  return {
    symptoms: [],
    differentials: [],
    diagnosis: null,
    rows: [],
    labs: [],
    patient: { age: 34, allergies: [] },
    transcript: [],
    ...over,
  };
}

const ids = (xs: { ruleId: string }[]): string[] => xs.map((f) => f.ruleId);

describe("data/contraindications.json", () => {
  const rules = contraData as unknown as ContraRule[];
  it("has 20-30 unique, unreviewed rules", () => {
    expect(rules.length).toBeGreaterThanOrEqual(20);
    expect(rules.length).toBeLessThanOrEqual(30);
    expect(new Set(rules.map((r) => r.id)).size).toBe(rules.length);
    for (const r of rules) {
      expect(r.reviewedBy).toBeNull();
      expect(r.reviewNote).toBeNull();
      expect(r.source.length).toBeGreaterThan(5);
    }
  });
});

describe("drug-disease: dengue", () => {
  const transcript = [
    line("t1", "mujhe tez bukhar hai 2 din se"),
    line("t2", "write ibuprofen 400 tds", "doctor"),
  ];
  const base = {
    symptoms: [chip("fever", "tez bukhar", { durationDays: 2 })],
    differentials: [DENGUE],
    transcript,
  };

  it("dengue + ibuprofen -> critical, cites fever line and ibuprofen row", () => {
    const out = secondOpinion(
      input({ ...base, rows: [row(1, "brufen-400", "ibuprofen 400 tds")] }),
    );
    const f = out.find((x) => x.ruleId === "dengue-nsaid");
    expect(f).toBeDefined();
    expect(f?.severity).toBe("critical");
    expect(f?.id).toBe("dengue-nsaid:r1");
    expect(f?.status).toBe("open");
    expect(f?.citations.transcriptLineIds).toEqual(expect.arrayContaining(["t1", "t2"]));
    expect(f?.citations.rowIds).toEqual(["r1"]);
    expect(f?.citations.ruleIds).toEqual(["dengue-nsaid"]);
    expect(f?.reasoning.length).toBeGreaterThanOrEqual(2);
    expect(f?.reasoning.length).toBeLessThanOrEqual(4);
  });

  it("dengue + paracetamol -> no finding", () => {
    expect(
      secondOpinion(input({ ...base, rows: [row(1, "dolo-650")], labs: [lab("CBC")] })),
    ).toEqual([]);
  });

  it("dengue + aspirin -> critical", () => {
    const out = secondOpinion(
      input({ ...base, rows: [row(1, "ecosprin-75")], labs: [lab("CBC")] }),
    );
    expect(out.find((f) => f.ruleId === "dengue-aspirin")?.severity).toBe("critical");
  });

  it("dengue named only in the diagnosis also triggers", () => {
    const out = secondOpinion(input({ diagnosis: "Dengue fever", rows: [row(1, "zerodol-p")] }));
    expect(ids(out)).toContain("dengue-nsaid");
  });

  it("negated fever never triggers", () => {
    const out = secondOpinion(
      input({
        symptoms: [chip("fever", "tez bukhar", { negated: true, durationDays: 6 })],
        transcript: [line("t1", "no tez bukhar")],
        rows: [row(1, "brufen-400")],
      }),
    );
    expect(out).toEqual([]);
  });
});

describe("stewardship: viral URTI", () => {
  const symptoms = [chip("cough", "khansi"), chip("runny_nose", "naak behna")];
  const transcript = [
    line("t1", "khansi aur naak behna hai"),
    line("t2", "azithromycin 500 od", "doctor"),
  ];

  it("URTI + azithromycin -> major stewardship", () => {
    const out = secondOpinion(
      input({ symptoms, transcript, rows: [row(1, "azithral-500", "azithromycin 500 od")] }),
    );
    const f = out.find((x) => x.ruleId === "urti-antibiotic");
    expect(f?.severity).toBe("major");
    expect(f?.citations.transcriptLineIds).toEqual(expect.arrayContaining(["t1", "t2"]));
  });

  it("not flagged when fever has lasted 4+ days", () => {
    const out = secondOpinion(
      input({
        symptoms: [...symptoms, chip("fever", "bukhar", { durationDays: 5 })],
        transcript,
        rows: [row(1, "azithral-500")],
        labs: [lab("CBC")],
      }),
    );
    expect(ids(out)).not.toContain("urti-antibiotic");
  });

  it("not flagged when sputum / bacterial features are present", () => {
    const out = secondOpinion(
      input({ symptoms: [...symptoms, chip("sputum", "balgam")], rows: [row(1, "mox-500")] }),
    );
    expect(ids(out)).not.toContain("urti-antibiotic");
  });
});

describe("missing test: fever > 3 days", () => {
  const symptoms = [chip("fever", "bukhar", { durationDays: 4 })];
  const transcript = [line("t1", "bukhar 4 din se hai")];

  it("fever 4 d without labs -> major missing_test, consult-level", () => {
    const out = secondOpinion(input({ symptoms, transcript, rows: [row(1, "dolo-650")] }));
    const f = out.find((x) => x.ruleId === "fever-no-workup");
    expect(f?.severity).toBe("major");
    expect(f?.id).toBe("fever-no-workup:consult");
    expect(f?.citations.transcriptLineIds).toEqual(["t1"]);
  });

  it("CBC ordered -> none", () => {
    const out = secondOpinion(input({ symptoms, transcript, labs: [lab("CBC")] }));
    expect(ids(out)).not.toContain("fever-no-workup");
  });

  it("fever 3 d -> none", () => {
    const out = secondOpinion(input({ symptoms: [chip("fever", "bukhar", { durationDays: 3 })] }));
    expect(ids(out)).not.toContain("fever-no-workup");
  });
});

describe("age rules", () => {
  it("child 10 y + ciprofloxacin -> critical", () => {
    const out = secondOpinion(input({ patient: { age: 10 }, rows: [row(1, "ciplox-500")] }));
    expect(out.find((f) => f.ruleId === "fq-child")?.severity).toBe("critical");
  });
  it("adult + ciprofloxacin -> none", () => {
    expect(ids(secondOpinion(input({ rows: [row(1, "ciplox-500")] })))).not.toContain("fq-child");
  });
  it("unknown age never triggers", () => {
    expect(secondOpinion(input({ patient: { age: null }, rows: [row(1, "ciplox-500")] }))).toEqual(
      [],
    );
  });
  it("child 8 y + aspirin -> critical (Reye)", () => {
    const out = secondOpinion(input({ patient: { age: 8 }, rows: [row(1, "ecosprin-75")] }));
    expect(out.find((f) => f.ruleId === "aspirin-child")?.severity).toBe("critical");
  });
});

describe("missing ORS", () => {
  const symptoms = [chip("diarrhoea", "loose motion")];
  it("diarrhoea without ORS -> major missing_drug; with ORS -> none", () => {
    const without = secondOpinion(input({ symptoms, rows: [row(1, "sporlac")] }));
    expect(without.find((f) => f.ruleId === "gastroenteritis-no-ors")?.severity).toBe("major");
    const withOrs = secondOpinion(input({ symptoms, rows: [row(1, "ors-electral")] }));
    expect(ids(withOrs)).not.toContain("gastroenteritis-no-ors");
  });
});

describe("allergy", () => {
  it("penicillin allergy + amoxicillin -> critical", () => {
    const out = secondOpinion(
      input({
        patient: { age: 30, allergies: ["Penicillin"] },
        transcript: [line("t1", "allergic to penicillin")],
        rows: [row(1, "mox-500")],
      }),
    );
    const f = out.find((x) => x.ruleId === "allergy-penicillin");
    expect(f?.severity).toBe("critical");
    expect(f?.citations.transcriptLineIds).toContain("t1");
    expect(f?.citations.rowIds).toEqual(["r1"]);
  });
  it("penicillin allergy + cefixime -> major cross-reactivity only", () => {
    const out = secondOpinion(
      input({ patient: { age: 30, allergies: ["penicillin"] }, rows: [row(1, "taxim-o-200")] }),
    );
    expect(ids(out)).toEqual(["allergy-penicillin-cephalosporin"]);
    expect(out[0].severity).toBe("major");
  });
  it("exact-drug allergy outside any class rule", () => {
    const out = secondOpinion(
      input({ patient: { age: 30, allergies: ["metronidazole"] }, rows: [row(1, "metrogyl-400")] }),
    );
    expect(ids(out)).toEqual(["allergy-exact-drug"]);
  });
  it("no double-fire when a class rule already covers the row", () => {
    const out = secondOpinion(
      input({ patient: { age: 30, allergies: ["amoxicillin"] }, rows: [row(1, "mox-500")] }),
    );
    expect(ids(out)).toEqual(["allergy-penicillin"]);
  });
  it("no allergies -> nothing", () => {
    expect(secondOpinion(input({ rows: [row(1, "mox-500")] }))).toEqual([]);
  });
});

describe("drug-drug pairs", () => {
  const pair = (a: string, b: string, rule: string) => {
    const f = secondOpinion(input({ rows: [row(1, a), row(2, b)] })).find((x) => x.ruleId === rule);
    return {
      id: f?.id,
      rowIds: f?.citations.rowIds.toSorted(),
      severity: f?.severity,
    };
  };

  it.each([
    ["brufen-400", "zerodol-p", "nsaid-nsaid", "major"],
    ["brufen-400", "ecosprin-75", "nsaid-aspirin", "major"],
    ["zerodol-p", "losar-50", "nsaid-arb", "major"],
    ["azithral-500", "ondem-4", "macrolide-qt", "major"],
    ["ciplox-500", "deriphyl", "fq-theophylline", "major"],
    ["amaryl-1", "glynase-5", "sulfonylurea-duplicate", "major"],
    ["losar-50", "telma-40", "arb-duplicate", "major"],
    ["ciplox-500", "shelcal-500", "fq-polyvalent-cation", "minor"],
  ])("%s + %s -> %s (%s)", (a, b, rule, severity) => {
    expect(pair(a, b, rule)).toEqual({ id: `${rule}:r2`, rowIds: ["r1", "r2"], severity });
  });

  it("same molecule twice is not a pair", () => {
    expect(secondOpinion(input({ rows: [row(1, "dolo-650"), row(2, "crocin-500")] }))).toEqual([]);
  });

  it("three NSAIDs give unique ids anchored on later rows", () => {
    const out = secondOpinion(
      input({ rows: [row(1, "brufen-400"), row(2, "zerodol-p"), row(3, "meftal-spas")] }),
    );
    const nn = out.filter((f) => f.ruleId === "nsaid-nsaid");
    expect(nn.map((f) => f.id)).toEqual(["nsaid-nsaid:r2", "nsaid-nsaid:r3"]);
    expect(nn[1].citations.rowIds.toSorted()).toEqual(["r1", "r2", "r3"]);
  });
});

describe("ordering and determinism", () => {
  const full = (): SecondOpinionInput =>
    input({
      symptoms: [chip("fever", "tez bukhar", { durationDays: 5 })],
      differentials: [DENGUE],
      patient: { age: 10, allergies: ["penicillin"] },
      transcript: [line("t1", "tez bukhar 5 din")],
      rows: [row(1, "brufen-400"), row(2, "zerodol-p"), row(3, "mox-500"), row(4, "ciplox-500")],
    });

  it("is sorted critical -> minor, then rule id; stable across calls", () => {
    const a = secondOpinion(full());
    const b = secondOpinion(full());
    expect(a).toEqual(b);
    const rank = { critical: 0, major: 1, minor: 2 } as const;
    const key = (f: (typeof a)[number]) => `${rank[f.severity]}:${f.ruleId}`;
    expect(a.map(key)).toEqual(a.map(key).toSorted());
    expect(new Set(a.map((f) => f.id)).size).toBe(a.length);
    expect(a[0].severity).toBe("critical");
  });

  it("does not depend on row array order", () => {
    const f = full();
    const shuffled = { ...f, rows: f.rows.toReversed() };
    expect(secondOpinion(shuffled)).toEqual(secondOpinion(f));
  });
});
