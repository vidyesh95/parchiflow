import { describe, expect, it } from "vitest";
import { createInitialState } from "@/lib/workflow/initial";
import { buildWhatsAppMessage, waMeUrl } from "@/lib/clinical/whatsapp";
import type { PrescriptionRow, SymptomChip } from "@/lib/clinical";
import type { WorkflowState } from "@/lib/workflow/types";

const CTX = { clinicName: "Shree Sai Clinic, Pune", doctorName: "Dr. A. Deshmukh" };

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

describe("buildWhatsAppMessage", () => {
  it("includes bold clinic, medicine with generic, and Devanagari line", () => {
    const msg = buildWhatsAppMessage(
      makeState({ rows: [ROW], diagnosis: "Viral fever", symptoms: [fever(false)] }),
      CTX,
    );
    expect(msg).toContain("*Shree Sai Clinic, Pune*");
    expect(msg).toContain("Paracetamol 650mg");
    expect(msg).toMatch(/[ऀ-ॿ]/);
    expect(msg).toContain("Follow up if fever persists");
  });

  it("omits the fever follow-up when fever is absent or negated", () => {
    const msg = buildWhatsAppMessage(makeState({ rows: [ROW], symptoms: [fever(true)] }), CTX);
    expect(msg).not.toContain("Follow up if fever");
  });
});

describe("waMeUrl", () => {
  it("builds a wa.me link with digits and encoded text", () => {
    expect(waMeUrl("+91 98765-43210", "hi there")).toBe("https://wa.me/919876543210?text=hi%20there");
  });
  it("falls back to the share-picker URL without a phone", () => {
    expect(waMeUrl(null, "x")).toBe("https://wa.me/?text=x");
  });
});
