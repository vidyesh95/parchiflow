import { describe, expect, it } from "vitest";
import { SCENARIOS } from "@/data/scenarios";
import {
  analyzeConversation,
  applyFlagOption,
  buildFhirBundle,
  deleteLine,
  detectCommand,
  evaluateProtocols,
  hasOpenFlags,
  instructionFor,
  matchDrug,
  normalize,
  parseDictation,
  resolveByVoice,
  savings,
  validateRows,
  createIdGenerator,
} from "@/lib/clinical";
import type { PrescriptionRow, SymptomChip } from "@/lib/clinical";

const PATIENT = { age: 40 };
const nextId = createIdGenerator();

function toRows(text: string): PrescriptionRow[] {
  const parsed = parseDictation(text, "en-IN");
  const rows = parsed.rows.map((r, i) => ({
    ...r,
    id: nextId("row"),
    line: i + 1,
    flags: [],
    confirmed: false,
  }));
  return validateRows(rows, PATIENT);
}

function chips(text: string, speaker?: "doctor" | "patient"): SymptomChip[] {
  return analyzeConversation(text, "hi-IN", speaker).symptoms.map((s, i) => ({
    ...s,
    id: `s${i}`,
    firstSeenTs: 0,
  }));
}

describe("normalize", () => {
  it("maps number words and Devanagari digits", () => {
    expect(normalize("Teen din")).toBe("3 din");
    expect(normalize("don divas")).toBe("2 divas");
    expect(normalize("chaar din se bukhar")).toBe("4 din se bukhar");
    expect(normalize("dus din")).toBe("10 din");
    expect(normalize("तीन दिन")).toBe("3 दिन");
    expect(normalize("do baar")).toBe("2 baar");
    expect(normalize("line two")).toBe("line 2");
    expect(normalize("Pan-D 40!")).toBe("pan d 40");
  });
});

describe("scenario dictations", () => {
  const fever = SCENARIOS.find((s) => s.id === "fever-hinglish")!;
  const dictation = fever.lines.find((l) => l.text.startsWith("Diagnosis"))!;

  it("fever scenario parses rows, diagnosis and labs", () => {
    const p = parseDictation(dictation.text, "en-IN");
    expect(p.diagnosis).toBe("Viral fever");
    expect(p.rows).toHaveLength(2);
    const [dolo, pan] = p.rows;
    expect(dolo).toMatchObject({
      drugId: "dolo-650",
      brand: "Dolo 650",
      frequency: "TDS",
      durationDays: 5,
      meal: "after_food",
      strengthMg: 650,
    });
    expect(pan).toMatchObject({
      drugId: "pan-d-40",
      frequency: "OD",
      durationDays: 5,
      meal: "empty_stomach",
    });
    expect(p.labs.map((l) => l.name)).toEqual(["CBC", "Dengue NS1 Antigen"]);
    expect(hasOpenFlags(validateRows(toRows(dictation.text), PATIENT))).toBe(false);
  });

  it("gastric scenario parses incl. leading command sentence", () => {
    const g = SCENARIOS.find((s) => s.id === "gastric-marathi")!;
    const text = g.lines.find((l) => l.text.startsWith("Prescription likho"))!.text;
    expect(detectCommand(text)?.type).toBe("start_dictation");
    const p = parseDictation(text, "mr-IN");
    expect(p.diagnosis).toBe("Acid peptic disease");
    expect(p.rows.map((r) => [r.drugId, r.frequency, r.durationDays, r.meal])).toEqual([
      ["pan-40", "OD", 14, "empty_stomach"],
      ["digene", "TDS", 7, "after_food"],
    ]);
    expect(p.labs.map((l) => l.name)).toEqual(["H. pylori stool antigen"]);
    expect(hasOpenFlags(toRows(text))).toBe(false);
  });

  it("noisy scenario raises LASA + overdose, then resolves", () => {
    const n = SCENARIOS.find((s) => s.id === "noisy-lasa")!;
    const text = n.lines.find((l) => l.text.startsWith("Diagnosis"))!.text;
    let rows = toRows(text);
    expect(rows).toHaveLength(2);
    const lasa = rows[0]!.flags.find((f) => f.kind === "lasa")!;
    expect(lasa.prompt).toBe("Doctor, did you mean Azithromycin 500mg or Erythromycin?");
    expect(lasa.options.some((o) => o.label.startsWith("Erythromycin"))).toBe(true);
    const od = rows[1]!.flags.find((f) => f.kind === "overdose")!;
    expect(od.prompt).toBe(
      "Doctor, Paracetamol 6000 milligrams a day is above the 4 gram limit. What dose should it be?",
    );

    // "Azithromycin 500" resolves the LASA flag
    const all = rows.flatMap((r) => r.flags);
    const hit = resolveByVoice("Azithromycin 500", all)!;
    expect(hit.flagId).toBe(lasa.id);
    rows = applyFlagOption(rows, hit.flagId, hit.optionIndex, PATIENT);
    expect(rows[0]!.flags).toHaveLength(0);
    expect(rows[1]!.flags.some((f) => f.kind === "overdose")).toBe(true);

    // "Line 2 hatao"
    const cmd = detectCommand("Line 2 hatao");
    expect(cmd).toEqual({ type: "delete_line", line: 2, lines: [2] });
    rows = deleteLine(rows, 2, PATIENT);
    expect(rows).toHaveLength(1);
    expect(hasOpenFlags(rows)).toBe(false);

    // add Dolo
    const extra = parseDictation("Tab Dolo 650 TDS for 3 days", "en-IN").rows[0]!;
    rows = validateRows(
      [...rows, { ...extra, id: "r-extra", line: 2, flags: [], confirmed: false }],
      PATIENT,
    );
    expect(hasOpenFlags(rows)).toBe(false);
  });

  it("noise lines carry noise below the gate", () => {
    const n = SCENARIOS.find((s) => s.id === "noisy-lasa")!;
    const noise = n.lines.filter((l) => l.noise);
    expect(noise.length).toBeGreaterThanOrEqual(3);
    for (const l of noise) expect(l.noise!.peakDb).toBeLessThan(-45);
    const clean = SCENARIOS.flatMap((s) => s.lines).filter((l) => !l.noise);
    expect(clean.some((l) => /crowd chatter/.test(l.text))).toBe(false);
  });
});

describe("conversation analysis", () => {
  it("fever Hinglish: fever 3 days, myalgia, vomiting negated, headache", () => {
    const a = analyzeConversation(
      "Doctor sahib, teen din se tez bukhar hai aur badan toot raha hai.",
      "hi-IN",
    );
    expect(a.speaker).toBe("patient");
    expect(a.symptoms).toHaveLength(2);
    expect(a.symptoms[0]).toMatchObject({
      key: "fever",
      term: "High-grade fever",
      durationDays: 3,
      negated: false,
    });
    expect(a.symptoms[1]).toMatchObject({ key: "myalgia", negated: false });
    expect(a.symptoms[1]!.durationDays).toBeUndefined();
    expect(a.gloss).toBe("Fever ×3 days (high-grade), myalgia");

    const b = analyzeConversation("Ulti nahi hai, sir mein dard hai.", "hi-IN");
    expect(b.speaker).toBe("patient");
    expect(b.symptoms).toEqual([
      expect.objectContaining({ key: "vomiting", negated: true }),
      expect.objectContaining({ key: "headache", negated: false }),
    ]);
  });

  it("doctor lines produce askedKeys only", () => {
    const d = analyzeConversation("Koi ulti ya pet dard? BP check kiya?", "hi-IN");
    expect(d.speaker).toBe("doctor");
    expect(d.symptoms).toEqual([]);
    expect(d.askedKeys).toEqual(expect.arrayContaining(["vomiting", "abdominal_pain", "bp"]));
  });

  it("Devanagari symptom idioms", () => {
    const a = analyzeConversation("मुझे तेज़ बुखार है, तीन दिन से", "hi-IN");
    expect(a.symptoms[0]).toMatchObject({
      key: "fever",
      term: "High-grade fever",
      durationDays: 3,
    });
  });

  it("Marathi gastric symptoms", () => {
    const a = analyzeConversation(
      "Doctor, don divas pasun potat jaljal hote ani ambat dhekar yetat.",
      "mr-IN",
    );
    expect(a.symptoms.map((s) => s.key)).toEqual(["gastritis", "reflux"]);
    expect(a.symptoms[0]!.durationDays).toBe(2);
    const b = analyzeConversation("पोटात जळजळ होते", "mr-IN");
    expect(b.symptoms[0]!.key).toBe("gastritis");
    const c = analyzeConversation("Jevan zalyavar jast tras hoto.", "mr-IN");
    expect(c.symptoms[0]!.key).toBe("postprandial_pain");
  });

  it("noisy scenario patient lines", () => {
    const a = analyzeConversation("Bukhar nahi hai, gala baith gaya hai.", "hi-IN");
    expect(a.symptoms).toEqual([
      expect.objectContaining({ key: "fever", negated: true }),
      expect.objectContaining({ key: "pharyngitis", negated: false }),
    ]);
  });
});

describe("protocol nudges", () => {
  it("dengue nudges appear and close when doctor asks about rash", () => {
    const s = chips("Doctor sahib, teen din se tez bukhar hai aur badan toot raha hai.");
    const open = evaluateProtocols(s, new Set());
    expect(open.differentials.map((d) => d.id)).toContain("dengue");
    const rash = open.nudges.find((n) => n.id === "dengue.rash")!;
    expect(rash.asked).toBe(false);
    expect(open.nudges.filter((n) => !n.asked).length).toBeLessThanOrEqual(3);
    expect(open.suggestedLabs).toEqual(expect.arrayContaining(["CBC", "Dengue NS1 Antigen"]));

    const asked = analyzeConversation("Koi rash ya daane?", "hi-IN", "doctor").askedKeys;
    expect(asked).toContain("rash");
    const closed = evaluateProtocols(s, new Set(asked));
    expect(closed.nudges.find((n) => n.id === "dengue.rash")!.asked).toBe(true);
    // asked nudges sort after open ones
    const idx = closed.nudges.findIndex((n) => n.id === "dengue.rash");
    expect(closed.nudges.slice(0, idx).every((n) => !n.asked)).toBe(true);
  });

  it("acid peptic protocol triggers for Marathi gastric symptoms", () => {
    const s = chips("Doctor, don divas pasun potat jaljal hote ani ambat dhekar yetat.");
    const ev = evaluateProtocols(s, new Set());
    expect(ev.differentials[0]?.id).toBe("acid_peptic");
    expect(ev.differentials[0]?.badge).toBe("Standard APD protocol");
    expect(ev.nudges.map((n) => n.id)).toContain("acid_peptic.red_flag_bleed");
  });
});

describe("drug matching & safety", () => {
  it("Devanagari drug names and mishearings", () => {
    expect(matchDrug("डोलो 650").drug?.id).toBe("dolo-650");
    expect(matchDrug("dollo 650").drug?.id).toBe("dolo-650");
    expect(matchDrug("pan d 40").drug?.id).toBe("pan-d-40");
    expect(matchDrug("pan 40").drug?.id).toBe("pan-40");
    expect(matchDrug("xyzqwerty").drug).toBeNull();
  });

  it("generic names map to a representative with generic brand", () => {
    const p = parseDictation("Tab Paracetamol 500 BD for 3 days", "en-IN").rows[0]!;
    expect(p.drugId).toBe("crocin-500");
    expect(p.brand).toBe("Paracetamol 500");
  });

  it("Azithro 500 raises LASA; Azithral/Azithromycin resolve", () => {
    const amb = toRows("Tab Azithro 500 OD for 3 days")[0]!;
    expect(amb.flags.map((f) => f.kind)).toContain("lasa");
    expect(toRows("Tab Azithral 500 OD for 3 days")[0]!.flags).toHaveLength(0);
    expect(toRows("Tab Azithromycin 500 OD for 3 days")[0]!.flags).toHaveLength(0);
    expect(toRows("Tab Erythrocin 500 BD for 5 days")[0]!.flags).toHaveLength(0);
    expect(toRows("Tab Glimepiride 1 OD for 5 days")[0]!.flags).toHaveLength(0);
    expect(toRows("Tab Glimpiride 1 OD for 5 days")[0]!.flags.map((f) => f.kind)).toContain("lasa");
  });

  it("Paracetamol 2000 TDS is an overdose; validateRows is idempotent", () => {
    const rows = toRows("Tab Paracetamol 2000 TDS for 3 days");
    expect(rows[0]!.flags.map((f) => f.kind)).toEqual(["overdose"]);
    const again = validateRows(rows, PATIENT);
    expect(again).toEqual(rows);
  });

  it("paediatric ceiling applies under age 12", () => {
    const rows = toRows("Tab Dolo 650 QID for 3 days"); // 2600 mg/day
    expect(rows[0]!.flags).toHaveLength(0);
    const peds = validateRows(rows, { age: 8 });
    expect(peds[0]!.flags.map((f) => f.kind)).toContain("overdose");
  });

  it("unknown drug, duplicate molecule, and confirmed rows", () => {
    const unknown = toRows("Tab Zzyzx 10 OD for 3 days");
    expect(unknown[0]!.flags.map((f) => f.kind)).toEqual(["unknown_drug"]);
    const dup = toRows("Tab Pan 40 OD for 5 days. Cap Pan-D 40 OD for 5 days");
    expect(dup[1]!.flags.map((f) => f.kind)).toEqual(["duplicate"]);
    const confirmed = validateRows(
      toRows("Tab Paracetamol 2000 TDS for 3 days").map((r) => ({ ...r, confirmed: true })),
      PATIENT,
    );
    expect(confirmed[0]!.flags).toHaveLength(0);
  });

  it("gemini-sourced rows still go through the validator", () => {
    const row: PrescriptionRow = {
      id: "g1",
      line: 1,
      drugId: "azithral-500",
      rawText: "azithro",
      form: "Tab",
      brand: "Azithral 500",
      generic: "Azithromycin 500mg",
      strengthMg: 500,
      frequency: "OD",
      durationDays: 3,
      meal: "any",
      brandPriceInr: 119,
      genericPriceInr: 55,
      confidence: 1,
      source: "gemini",
      flags: [],
      confirmed: false,
    };
    expect(validateRows([row], PATIENT)[0]!.flags.map((f) => f.kind)).toContain("lasa");
  });
});

describe("commands", () => {
  it("detects commands in Latin and Devanagari", () => {
    expect(detectCommand("Line 2 hatao")).toEqual({ type: "delete_line", line: 2, lines: [2] });
    expect(detectCommand("line two delete")).toEqual({ type: "delete_line", line: 2, lines: [2] });
    expect(detectCommand("remove line 2")).toEqual({ type: "delete_line", line: 2, lines: [2] });
    expect(detectCommand("लाइन 2 हटाओ")).toEqual({ type: "delete_line", line: 2, lines: [2] });
    expect(detectCommand("ParchiFlow, naya patient")).toEqual({ type: "new_patient" });
    expect(detectCommand("Write parchi.")?.type).toBe("start_dictation");
    expect(detectCommand("पर्ची लिखो")?.type).toBe("start_dictation");
    expect(detectCommand("parchi likho")?.type).toBe("start_dictation");
    expect(detectCommand("Done parchi")).toEqual({ type: "done" });
    expect(detectCommand("bas")).toEqual({ type: "done" });
    expect(detectCommand("theek hai confirm")).toEqual({ type: "confirm" });
    expect(detectCommand("change")).toEqual({ type: "change" });
    expect(detectCommand("Add Tab Cetzine 10 HS")).toEqual({ type: "add" });
    expect(detectCommand("Tab Dolo 650 TDS for 3 days")).toBeNull();
    const added = parseDictation("Add Tab Cetzine 10 HS", "en-IN").rows[0]!;
    expect(added).toMatchObject({ drugId: "cetzine-10", frequency: "HS" });
  });
});

describe("regional, savings, FHIR", () => {
  const rows = toRows(
    "Tab Dolo 650 TDS for 5 days khane ke baad. Cap Pan-D 40 OD subah khali pet for 5 days",
  );

  it("localised instructions", () => {
    expect(instructionFor(rows[0]!, "hi-IN").text).toContain("सुबह-दोपहर-रात");
    expect(instructionFor(rows[0]!, "hi-IN").text).toContain("खाने के बाद");
    expect(instructionFor(rows[0]!, "hi-IN").text).toContain("5 दिन तक");
    expect(instructionFor(rows[0]!, "mr-IN").text).toContain("सकाळ-दुपार-रात्री");
    expect(instructionFor(rows[1]!, "hi-IN").text).toContain("खाली पेट");
    expect(instructionFor(rows[0]!, "ta-IN").text).toContain("சாப்பாட்டுக்குப் பிறகு");
  });

  it("savings positive and null-safe", () => {
    const s = savings(rows);
    expect(s.saved).toBeGreaterThan(0);
    expect(s.pct).toBeGreaterThan(40);
    expect(s.brandTotal).toBeGreaterThan(s.genericTotal);
    const unknown = toRows("Tab Zzyzx 10 OD for 3 days");
    expect(savings(unknown)).toEqual({ brandTotal: 0, genericTotal: 0, saved: 0, pct: 0 });
  });

  it("FHIR bundle has one MedicationRequest per row", () => {
    const labs = parseDictation("Advise CBC and Dengue NS1 test", "en-IN").labs.map((l, i) => ({
      ...l,
      id: `l${i}`,
    }));
    const input = {
      patient: {
        name: "Ramesh Kumar",
        age: 34,
        sex: "M" as const,
        abhaId: "91-4417-2093-5581",
        phone: null,
        lang: "hi-IN" as const,
      },
      diagnosis: "Viral fever",
      symptoms: [],
      rows,
      labs,
      committedAt: 1_700_000_000_000,
      doctorName: "Dr. Demo",
      clinicName: "Demo Clinic",
    };
    const bundle = buildFhirBundle(input) as {
      resourceType: string;
      type: string;
      entry: {
        resource: {
          resourceType: string;
          type?: { coding: { code: string }[] };
          identifier?: { system: string }[];
        };
      }[];
    };
    expect(bundle.resourceType).toBe("Bundle");
    expect(bundle.type).toBe("document");
    const count = (t: string) => bundle.entry.filter((e) => e.resource.resourceType === t).length;
    expect(count("MedicationRequest")).toBe(rows.length);
    expect(count("ServiceRequest")).toBe(2);
    expect(count("Composition")).toBe(1);
    expect(count("Patient")).toBe(1);
    expect(count("Practitioner")).toBe(1);
    expect(count("Encounter")).toBe(1);
    expect(count("Condition")).toBe(1);
    const comp = bundle.entry.find((e) => e.resource.resourceType === "Composition")!.resource;
    expect(comp.type?.coding[0]?.code).toBe("440545006");
    const pat = bundle.entry.find((e) => e.resource.resourceType === "Patient")!.resource;
    expect(pat.identifier?.[0]?.system).toBe("https://healthid.ndhm.gov.in");
    expect(JSON.stringify(buildFhirBundle(input))).toBe(JSON.stringify(bundle));
  });
});

import { validateRows as _validate } from "../safety";
import type { PrescriptionRow as _Row } from "../types";

const pedsRow = (brand: string, strengthMg: number): _Row => ({
  id: "r1",
  line: 1,
  drugId: null,
  rawText: `Tab ${brand}`,
  form: "Tab",
  brand,
  generic: null,
  strengthMg,
  frequency: "TDS",
  durationDays: 3,
  meal: "after_food",
  brandPriceInr: null,
  genericPriceInr: null,
  confidence: 1,
  source: "local",
  flags: [],
  confirmed: false,
});

const doloRow = (): _Row => ({
  id: "r1",
  line: 1,
  drugId: null,
  rawText: "Tab Dolo 650",
  form: "Tab",
  brand: "Dolo 650",
  generic: null,
  strengthMg: 650,
  frequency: "TDS",
  durationDays: 3,
  meal: "after_food",
  brandPriceInr: null,
  genericPriceInr: null,
  confidence: 1,
  source: "local",
  flags: [],
  confirmed: false,
});

describe("paediatric safety", () => {
  it("flags a child Rx when the drug has no paediatric ceiling", () => {
    const [r] = _validate([pedsRow("Telma 40", 40)], { age: 6 });
    expect(r.flags.map((f) => f.kind)).toContain("peds_unverified");
  });
  it("does not flag adults for missing paediatric ceiling", () => {
    const [r] = _validate([pedsRow("Telma 40", 40)], { age: 34 });
    expect(r.flags.map((f) => f.kind)).not.toContain("peds_unverified");
  });
});

describe("weight-based paediatric ceiling", () => {
  it("Dolo 650 TDS for a 20 kg child exceeds 60 mg/kg/day", () => {
    const [r] = _validate([doloRow()], { age: 6, weightKg: 20 });
    const f = r.flags.find((x) => x.kind === "overdose");
    expect(f?.message).toMatch(/1200 mg\/day/);
  });
  it("same Rx is fine for an adult", () => {
    const [r] = _validate([doloRow()], { age: 34, weightKg: 70 });
    expect(r.flags).toHaveLength(0);
  });
});

import { detectCommand as detectCommandDeva } from "@/lib/clinical/commands";
describe("English commands transcribed in Devanagari", () => {
  it.each([
    ["राइट पर्ची", "start_dictation"],
    ["डन पर्ची", "done"],
    ["न्यू पेशेंट", "new_patient"],
  ])("%s → %s", (text, type) => {
    expect(detectCommandDeva(text)?.type).toBe(type);
  });
});

describe("en-IN mis-hearings of dictation commands", () => {
  it.each([
    ["Write Parchi.", "start_dictation"],
    ["right parchi", "start_dictation"],
    ["write purchi", "start_dictation"],
    ["Done Parchi.", "done"],
  ])("%s → %s", (text, type) => {
    expect(detectCommandDeva(text)?.type).toBe(type);
  });

  it("'done party' is a loose DONE: only while DICTATING", () => {
    expect(detectCommandDeva("done party")).toBeNull();
    expect(detectCommandDeva("done party", { stage: "DICTATING" })?.type).toBe("done");
  });

  it("'write party' is a loose START: only while LISTENING with a symptom", () => {
    expect(detectCommandDeva("write party")).toBeNull();
    expect(detectCommandDeva("write party", { stage: "LISTENING", symptomCount: 1 })?.type).toBe(
      "start_dictation",
    );
  });
});

describe("write/done parchi anywhere, fuzzy spelling", () => {
  it.each([
    ["Did you lift something heavy write parchi", "start_dictation"],
    ["okay right purchi", "start_dictation"],
    ["Write Parchy. Diagnosis acute bronchitis", "start_dictation"],
    ["parchi likho", "start_dictation"],
    ["okay done parchi", "done"],
    ["Done Purchy.", "done"],
    ["I wrote a letter yesterday", null],
    ["Tab Dolo 650 TDS for 3 days", null],
  ])("%s → %s", (text, type) => {
    expect(detectCommandDeva(text)?.type ?? null).toBe(type);
  });

  it("returns only the text after a mid-sentence command as dictation", () => {
    const c = detectCommandDeva("lifted a heavy bag write parchi diagnosis acute bronchitis");
    expect(c?.type).toBe("start_dictation");
    expect(c && "rest" in c ? c.rest : "").toBe("diagnosis acute bronchitis");
  });
});
