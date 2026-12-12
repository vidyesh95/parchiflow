import { describe, expect, it } from "vitest";
import { buildFhirBundle } from "@/lib/clinical/fhir";
import { createInitialState } from "@/lib/workflow/initial";

interface Resource {
  resourceType: string;
  code?: { coding?: Array<{ system: string; code: string; display: string }>; text?: string };
  section?: Array<{ title: string; code: { coding: Array<{ system: string; code: string }> } }>;
}
interface Bundle {
  entry: Array<{ resource: Resource }>;
}

function bundleFor(diagnosis: string | null): Resource[] {
  const patient = createInitialState().patient;
  const bundle = buildFhirBundle({
    patient,
    diagnosis,
    symptoms: [],
    rows: [],
    labs: [],
    committedAt: 1_700_000_000_000,
    doctorName: "Dr. Demo",
    clinicName: "Demo Clinic",
  }) as Bundle;
  return bundle.entry.map((e) => e.resource);
}

describe("buildFhirBundle Condition coding", () => {
  it("adds ICD-10 coding for a known diagnosis and keeps the text", () => {
    const cond = bundleFor("Dengue Fever").find((r) => r.resourceType === "Condition");
    expect(cond?.code?.text).toBe("Dengue Fever");
    expect(cond?.code?.coding).toEqual([
      { system: "http://hl7.org/fhir/sid/icd-10", code: "A97.9", display: "Dengue, unspecified" },
    ]);
  });

  it("leaves coding out for an unknown diagnosis", () => {
    const cond = bundleFor("Zzyzx syndrome").find((r) => r.resourceType === "Condition");
    expect(cond?.code?.text).toBe("Zzyzx syndrome");
    expect(cond?.code?.coding).toBeUndefined();
  });

  it("labels the LOINC 29308-4 diagnosis section with the LOINC system", () => {
    const comp = bundleFor("Dengue Fever").find((r) => r.resourceType === "Composition");
    const dx = comp?.section?.find((s) => s.title === "Diagnosis");
    expect(dx?.code.coding[0]).toMatchObject({ system: "http://loinc.org", code: "29308-4" });
  });
});
