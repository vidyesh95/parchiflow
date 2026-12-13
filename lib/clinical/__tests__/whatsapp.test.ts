import { describe, expect, it } from "vitest";
import { createInitialState } from "@/lib/workflow/initial";
import { buildFhirBundle } from "@/lib/clinical/fhir";
import { buildWhatsAppLayout, buildWhatsAppMessage, waMeUrl } from "@/lib/clinical/whatsapp";
import type { LangCode } from "@/lib/clinical/types";
import type { PrescriptionRow, SymptomChip } from "@/lib/clinical";
import type { WorkflowState } from "@/lib/workflow/types";

const CTX = { clinicName: "Shree Sai Clinic, Virar", doctorName: "Dr. A. Deshmukh" };

const ROW: PrescriptionRow = {
  id: "r1",
  line: 1,
  drugId: "dolo-650",
  rawText: "dolo 650 tds 3 days",
  form: "Tab",
  brand: "Dolo 650",
  generic: "Paracetamol 650mg",
  strengthMg: 650,
  frequency: "TDS",
  durationDays: 3,
  meal: "after_food",
  brandPriceInr: 30,
  genericPriceInr: 8,
  confidence: 1,
  source: "local",
  flags: [],
  confirmed: true,
};

function fever(negated: boolean): SymptomChip {
  return { id: "s1", key: "fever", term: "Fever", source: "bukhar", negated, firstSeenTs: 0 };
}

function makeState(patch: Partial<WorkflowState>): WorkflowState {
  return { ...createInitialState(), stage: "COMMITTED", committedAt: 1_700_000_000_000, ...patch };
}

function withLang(lang: LangCode, patch: Partial<WorkflowState> = {}): WorkflowState {
  const base = makeState(patch);
  return { ...base, patient: { ...base.patient, name: "Sunita Patil", lang } };
}

describe("buildWhatsAppMessage", () => {
  it("is bilingual for Hindi: Hindi greeting + English, each medicine in both", () => {
    const msg = buildWhatsAppMessage(
      withLang("hi-IN", { rows: [ROW], diagnosis: "Viral fever", symptoms: [fever(false)] }),
      CTX,
    );
    expect(msg).toContain("*Shree Sai Clinic, Virar*");
    expect(msg).toContain("Namaste Sunita Patil, your medicines:");
    expect(msg).toContain("नमस्ते Sunita Patil, आपकी दवाइयाँ:");
    expect(msg).toContain("Paracetamol 650mg");
    expect(msg).toContain("1. *Tab Dolo 650 - ");
    expect(msg).toMatch(/\n {3}1\. Tab Dolo 650 - .*[ऀ-ॿ]/);
    expect(msg).toContain("Follow up if fever persists");
    expect(msg).toContain("बुखार 3 दिन से ज़्यादा रहे तो दोबारा दिखाएँ।");
  });

  it("is bilingual for Marathi with the Marathi greeting and follow-up", () => {
    const msg = buildWhatsAppMessage(
      withLang("mr-IN", { rows: [ROW], symptoms: [fever(false)] }),
      CTX,
    );
    expect(msg).toContain("नमस्कार Sunita Patil, तुमची औषधे:");
    expect(msg).toContain("ताप 3 दिवसांपेक्षा जास्त राहिल्यास पुन्हा दाखवा.");
    expect(msg).toContain("Follow up if fever persists");
  });

  it("is English only for en-IN patients", () => {
    const msg = buildWhatsAppMessage(
      withLang("en-IN", { rows: [ROW], symptoms: [fever(false)] }),
      CTX,
    );
    expect(msg).not.toMatch(/[ऀ-ॿ]/);
    expect(msg).toContain("Namaste Sunita Patil, your medicines:");
    expect(msg).toContain("Follow up if fever persists");
    expect(buildWhatsAppLayout(withLang("en-IN", { rows: [ROW] }), CTX).bilingual).toBe(false);
  });

  it("layout pairs English with the patient's language per row", () => {
    const layout = buildWhatsAppLayout(withLang("mr-IN", { rows: [ROW] }), CTX);
    expect(layout.bilingual).toBe(true);
    const med = layout.rows.find((r) => r.en.startsWith("1. *Tab Dolo"));
    expect(med?.regional).toMatch(/[ऀ-ॿ]/);
    const greeting = layout.rows[0];
    expect(greeting.regional).toContain("नमस्कार");
  });

  it("bilingual layout has no English-only rows; clinical terms stay English in both columns", () => {
    const layout = buildWhatsAppLayout(
      withLang("mr-IN", {
        rows: [ROW],
        diagnosis: "Acid peptic disease",
        labs: [{ id: "l1", name: "CBC" }] as WorkflowState["labs"],
        symptoms: [fever(false)],
      }),
      CTX,
    );
    expect(layout.rows.every((r) => r.regional !== null)).toBe(true);
    expect(layout.rows.find((r) => r.en.includes("is below"))?.regional).toContain("खाली");
    expect(layout.rows.find((r) => r.en.startsWith("*Diagnosis"))?.regional).toBe(
      "*निदान:* Acid peptic disease",
    );
    expect(layout.rows.find((r) => r.en.startsWith("*Tests"))?.regional).toContain("CBC");
  });

  it("omits the fever follow-up when fever is absent or negated", () => {
    const msg = buildWhatsAppMessage(
      withLang("hi-IN", { rows: [ROW], symptoms: [fever(true)] }),
      CTX,
    );
    expect(msg).not.toContain("Follow up if fever");
    expect(msg).not.toContain("दोबारा दिखाएँ");
  });
});

describe("explain link", () => {
  const URL = "https://parchiflow.vercel.app/explain#p=dengue&l=hi&m=dolo-650:tds:3:af";

  it("appends the family-explainer link once, with a Hindi lead-in", () => {
    const msg = buildWhatsAppMessage(withLang("hi-IN", { rows: [ROW] }), {
      ...CTX,
      explainUrl: URL,
    });
    expect(msg.split(URL).length - 1).toBe(1);
    expect(msg).toContain("दवाइयों की जानकारी");
  });

  it("omits the link when no url is given or there are no medicines", () => {
    expect(buildWhatsAppMessage(withLang("hi-IN", { rows: [ROW] }), CTX)).not.toContain("/explain");
    expect(
      buildWhatsAppMessage(withLang("en-IN", { rows: [] }), { ...CTX, explainUrl: URL }),
    ).not.toContain("/explain");
  });
});

describe("English-only clinical record", () => {
  it("FHIR bundle for a Marathi patient contains no Devanagari", () => {
    const base = withLang("mr-IN", { rows: [ROW], diagnosis: "Viral fever" });
    const json = JSON.stringify(
      buildFhirBundle({
        patient: base.patient,
        diagnosis: base.diagnosis,
        symptoms: [fever(false)],
        rows: [ROW],
        labs: [{ id: "l1", name: "CBC", rawText: "cbc" }],
        committedAt: 1_700_000_000_000,
        doctorName: "Dr. Demo",
        clinicName: "Demo Clinic",
      }),
    );
    expect(json).not.toMatch(/[ऀ-ॿ]/);
    expect(json).toContain("mr-IN");
  });
});

describe("waMeUrl", () => {
  it("builds a wa.me link with digits and encoded text", () => {
    expect(waMeUrl("+91 98765-43210", "hi there")).toBe(
      "https://wa.me/919876543210?text=hi%20there",
    );
  });
  it("falls back to the share-picker URL without a phone", () => {
    expect(waMeUrl(null, "x")).toBe("https://wa.me/?text=x");
  });
});

describe("Jan Aushadhi toggle", () => {
  it("shares the generic name only when the doctor's toggle is on", () => {
    const state = withLang("en-IN", { rows: [ROW] });
    expect(buildWhatsAppMessage(state, CTX)).toContain("Jan Aushadhi: Paracetamol 650mg");
    expect(buildWhatsAppMessage(state, { ...CTX, showGeneric: true })).toContain("Jan Aushadhi");
    expect(buildWhatsAppMessage(state, { ...CTX, showGeneric: false })).not.toContain(
      "Jan Aushadhi",
    );
  });
});

describe("WhatsApp follow-up code and honesty", () => {
  it("never says anything is attached, and carries the follow-up code on its own line", () => {
    const state = createInitialState();
    const msg = buildWhatsAppMessage(state, {
      clinicName: "C",
      doctorName: "D",
      followUpCode: "PFV1.abc|def",
    });
    expect(msg).not.toMatch(/attached/i);
    expect(msg.split("\n")).toContain("PFV1.abc|def");
    expect(buildWhatsAppMessage(state, { clinicName: "C", doctorName: "D" })).not.toContain(
      "PFV1.",
    );
  });
});

describe("Jan Aushadhi generic in every language", () => {
  it("shows the generic on the patient-language line too, and on neither when the toggle is off", () => {
    const base = createInitialState();
    const row = {
      id: "r1",
      line: 1,
      drugId: "dolo-650",
      rawText: "dolo 650 tds 5 days",
      form: "Tab",
      brand: "Dolo 650",
      generic: "Paracetamol 650mg",
      strengthMg: 650,
      frequency: "TDS",
      durationDays: 5,
      meal: "after_food",
      brandPriceInr: 30,
      genericPriceInr: 10,
      confidence: 1,
      source: "local",
      flags: [],
      confirmed: false,
    } as unknown as (typeof base.rows)[number];
    const state = { ...base, patient: { ...base.patient, lang: "hi-IN" as const }, rows: [row] };
    const on = buildWhatsAppLayout(state, { clinicName: "C", doctorName: "D" });
    const med = on.rows.find((r) => r.en.includes("Dolo 650"));
    expect(med?.en).toContain("Jan Aushadhi: Paracetamol 650mg");
    expect(med?.regional).toContain("Jan Aushadhi: Paracetamol 650mg");
    expect(med?.regional).toMatch(/[ऀ-ॿ]/);
    const off = buildWhatsAppLayout(state, {
      clinicName: "C",
      doctorName: "D",
      showGeneric: false,
    });
    const medOff = off.rows.find((r) => r.en.includes("Dolo 650"));
    expect(medOff?.en).not.toContain("Jan Aushadhi");
    expect(medOff?.regional).not.toContain("Jan Aushadhi");
  });
});

describe("WhatsApp advice block", () => {
  const advice = [
    { id: "a1", text: "Paani zyada piyo", en: "Drink plenty of fluids.", source: "voice" as const },
    { id: "a2", text: "Take rest", en: "take rest", source: "voice" as const },
    { id: "a3", text: "तीन दिवसांनी परत या", source: "voice" as const },
  ];

  it("lists advice after the tests, with the English gloss when it differs", () => {
    const msg = buildWhatsAppMessage(
      withLang("mr-IN", { rows: [ROW], labs: [{ id: "l1", name: "CBC", rawText: "cbc" }], advice }),
      CTX,
    );
    expect(msg).toContain("*Advice:*");
    expect(msg).toContain("- Paani zyada piyo — Drink plenty of fluids.");
    expect(msg).toContain("- Take rest\n");
    expect(msg).toContain("- तीन दिवसांनी परत या");
    expect(msg.indexOf("*Advice:*")).toBeGreaterThan(msg.indexOf("CBC"));
  });

  it("omits the block when there is no advice", () => {
    expect(buildWhatsAppMessage(withLang("en-IN", { rows: [ROW] }), CTX)).not.toContain("Advice");
  });
});
