import { icd10For } from "./icd10";
import { FREQ_PER_DAY } from "./types";
import type { FrequencyCode, LabTest, PatientInfo, PrescriptionRow, SymptomChip } from "./types";

export interface FhirBundleInput {
  patient: PatientInfo;
  diagnosis: string | null;
  symptoms: SymptomChip[];
  rows: PrescriptionRow[];
  labs: LabTest[];
  committedAt: number;
  doctorName: string;
  clinicName: string;
}

const SNOMED = "http://snomed.info/sct";
const LOINC = "http://loinc.org";
const ICD10 = "http://hl7.org/fhir/sid/icd-10";
const ABHA_SYSTEM = "https://healthid.ndhm.gov.in";
const TIMING_SYSTEM = "http://terminology.hl7.org/CodeSystem/v3-GTSAbbreviation";

const FREQUENCY_TEXT: Record<FrequencyCode, string> = {
  OD: "once daily",
  BD: "twice daily",
  TDS: "three times daily",
  QID: "four times daily",
  HS: "at bedtime",
  SOS: "only if needed",
  STAT: "immediately, once",
  WEEKLY: "once a week",
};

const MEAL_TEXT = {
  after_food: "after food",
  before_food: "before food",
  empty_stomach: "on an empty stomach",
  any: "",
} as const;

const TIMING_CODE: Record<FrequencyCode, string> = {
  OD: "QD",
  BD: "BID",
  TDS: "TID",
  QID: "QID",
  HS: "HS",
  SOS: "PRN",
  STAT: "STAT",
  WEEKLY: "WK",
};

function slug(s: string): string {
  return (
    s
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "x"
  );
}

/** Deterministic id derived only from inputs (no randomness, no clock). */
function stableId(input: FhirBundleInput, kind: string, suffix: string): string {
  return `${kind}-${slug(input.patient.abhaId ?? input.patient.name)}-${input.committedAt}-${slug(suffix)}`;
}

function dosageText(row: PrescriptionRow): string {
  const strength = row.strengthMg !== null ? ` ${row.strengthMg}mg` : "";
  const meal = MEAL_TEXT[row.meal];
  const duration = row.durationDays ? ` for ${row.durationDays} days` : "";
  return `${row.form} ${row.brand}${strength}, ${FREQUENCY_TEXT[row.frequency]}${meal ? `, ${meal}` : ""}${duration}`;
}

const ref = (type: string, id: string) => ({ reference: `${type}/${id}` });
const entry = (resource: { resourceType: string; id: string }) => ({
  fullUrl: `${resource.resourceType}/${resource.id}`,
  resource,
});

export function buildFhirBundle(input: FhirBundleInput): object {
  const { patient, rows, labs, diagnosis, committedAt, doctorName, clinicName } = input;
  const when = new Date(committedAt).toISOString();

  const patientId = stableId(input, "patient", patient.name);
  const practitionerId = stableId(input, "practitioner", doctorName);
  const encounterId = stableId(input, "encounter", "opd");
  const conditionId = stableId(input, "condition", diagnosis ?? "none");
  const compositionId = stableId(input, "composition", "rx");
  const orgId = stableId(input, "organization", clinicName);

  const patientRes = {
    resourceType: "Patient",
    id: patientId,
    identifier: patient.abhaId
      ? [
          {
            type: {
              coding: [
                {
                  system: "http://terminology.hl7.org/CodeSystem/v2-0203",
                  code: "MR",
                  display: "Medical record number",
                },
              ],
            },
            system: ABHA_SYSTEM,
            value: patient.abhaId,
          },
        ]
      : [],
    name: [{ text: patient.name }],
    gender:
      patient.sex === "M"
        ? "male"
        : patient.sex === "F"
          ? "female"
          : patient.sex === "O"
            ? "other"
            : "unknown",
    ...(patient.age !== null
      ? { extension: [{ url: "https://parchiflow.example/age-years", valueInteger: patient.age }] }
      : {}),
    ...(patient.phone ? { telecom: [{ system: "phone", value: patient.phone }] } : {}),
    communication: [
      {
        language: { coding: [{ system: "urn:ietf:bcp:47", code: patient.lang }] },
        preferred: true,
      },
    ],
  };

  const practitionerRes = {
    resourceType: "Practitioner",
    id: practitionerId,
    name: [{ text: doctorName }],
  };

  const organizationRes = { resourceType: "Organization", id: orgId, name: clinicName };

  const encounterRes = {
    resourceType: "Encounter",
    id: encounterId,
    status: "finished",
    class: {
      system: "http://terminology.hl7.org/CodeSystem/v3-ActCode",
      code: "AMB",
      display: "ambulatory",
    },
    subject: ref("Patient", patientId),
    participant: [{ individual: ref("Practitioner", practitionerId) }],
    serviceProvider: ref("Organization", orgId),
    period: { start: when, end: when },
  };

  const icd10 = icd10For(diagnosis);
  const conditionRes = diagnosis
    ? {
        resourceType: "Condition",
        id: conditionId,
        clinicalStatus: {
          coding: [
            { system: "http://terminology.hl7.org/CodeSystem/condition-clinical", code: "active" },
          ],
        },
        code: icd10
          ? { coding: [{ system: ICD10, code: icd10.code, display: icd10.label }], text: diagnosis }
          : { text: diagnosis },
        subject: ref("Patient", patientId),
        encounter: ref("Encounter", encounterId),
        recordedDate: when,
        note: input.symptoms.length
          ? [
              {
                text: input.symptoms
                  .map(
                    (s) =>
                      `${s.negated ? "No " : ""}${s.term}${s.durationDays ? ` x${s.durationDays}d` : ""}`,
                  )
                  .join("; "),
              },
            ]
          : undefined,
      }
    : null;

  const medicationRequests = rows.map((row) => ({
    resourceType: "MedicationRequest",
    id: stableId(input, "medicationrequest", `${row.line}-${row.brand}`),
    status: "active",
    intent: "order",
    medicationCodeableConcept: { text: row.generic ? `${row.brand} (${row.generic})` : row.brand },
    subject: ref("Patient", patientId),
    encounter: ref("Encounter", encounterId),
    authoredOn: when,
    requester: ref("Practitioner", practitionerId),
    dosageInstruction: [
      {
        text: dosageText(row),
        timing: {
          repeat: {
            // Weekly is "1 per 1 week"; everything else is N per day.
            frequency: row.frequency === "WEEKLY" ? 1 : FREQ_PER_DAY[row.frequency],
            period: 1,
            periodUnit: row.frequency === "WEEKLY" ? "wk" : "d",
            ...(row.durationDays
              ? {
                  boundsDuration: {
                    value: row.durationDays,
                    unit: "day",
                    system: "http://unitsofmeasure.org",
                    code: "d",
                  },
                }
              : {}),
          },
          code: { coding: [{ system: TIMING_SYSTEM, code: TIMING_CODE[row.frequency] }] },
        },
        asNeededBoolean: row.frequency === "SOS",
        ...(row.meal === "after_food" || row.meal === "before_food" || row.meal === "empty_stomach"
          ? { additionalInstruction: [{ text: MEAL_TEXT[row.meal] }] }
          : {}),
      },
    ],
  }));

  const serviceRequests = labs.map((lab) => ({
    resourceType: "ServiceRequest",
    id: stableId(input, "servicerequest", lab.name),
    status: "active",
    intent: "order",
    code: { text: lab.name },
    subject: ref("Patient", patientId),
    encounter: ref("Encounter", encounterId),
    authoredOn: when,
    requester: ref("Practitioner", practitionerId),
  }));

  const composition = {
    resourceType: "Composition",
    id: compositionId,
    status: "final",
    type: {
      coding: [{ system: SNOMED, code: "440545006", display: "Prescription record" }],
      text: "Prescription record",
    },
    subject: ref("Patient", patientId),
    encounter: ref("Encounter", encounterId),
    date: when,
    author: [ref("Practitioner", practitionerId)],
    title: "Prescription record",
    custodian: ref("Organization", orgId),
    section: [
      {
        title: "Medications",
        code: {
          coding: [{ system: SNOMED, code: "721912009", display: "Medication summary document" }],
        },
        entry: medicationRequests.map((m) => ref("MedicationRequest", m.id)),
      },
      ...(serviceRequests.length
        ? [
            {
              title: "Investigations",
              code: { coding: [{ system: SNOMED, code: "721963009", display: "Order document" }] },
              entry: serviceRequests.map((s) => ref("ServiceRequest", s.id)),
            },
          ]
        : []),
      ...(conditionRes
        ? [
            {
              title: "Diagnosis",
              code: { coding: [{ system: LOINC, code: "29308-4", display: "Diagnosis" }] },
              entry: [ref("Condition", conditionId)],
            },
          ]
        : []),
    ],
  };

  const resources = [
    composition,
    patientRes,
    practitionerRes,
    organizationRes,
    encounterRes,
    ...(conditionRes ? [conditionRes] : []),
    ...medicationRequests,
    ...serviceRequests,
  ];

  return {
    resourceType: "Bundle",
    id: stableId(input, "bundle", "rx"),
    type: "document",
    timestamp: when,
    identifier: {
      system: "https://parchiflow.example/bundle",
      value: stableId(input, "bundle", "rx"),
    },
    entry: resources.map((r) => entry(r as { resourceType: string; id: string })),
  };
}
