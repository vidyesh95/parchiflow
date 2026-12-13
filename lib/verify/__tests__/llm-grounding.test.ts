import { describe, expect, it } from "vitest";
import type { TranscriptLine } from "@/lib/clinical/types";
import {
  doctorSaidAdvice,
  doctorSaidDiagnosis,
  doctorSaidDrug,
  doctorSaidLab,
} from "../grounding";

let n = 0;
const line = (speaker: "doctor" | "patient", text: string): TranscriptLine => {
  n += 1;
  return { id: `l${n}`, speaker, text, lang: "en-IN", ts: n * 1000 };
};

const transcript = [
  line("patient", "Doctor mujhe Azithral chahiye aur Dengue ka test"),
  line("doctor", "Diagnosis viral fever. Tab Dolo 650 TDS for 3 days. Tab Pantoprazol 40 OD"),
  line("doctor", "CBC karwao. Paani zyada piyo aur aaram karo"),
];

describe("doctorSaidDrug", () => {
  it("accepts a brand, a molecule alias and a romanised mis-spelling the doctor said", () => {
    expect(doctorSaidDrug("Dolo 650", transcript)).toBe(true);
    expect(doctorSaidDrug("Paracetamol", transcript)).toBe(true);
    expect(doctorSaidDrug("Pantoprazole", transcript)).toBe(true);
  });
  it("rejects a drug nobody said, and one only the patient said", () => {
    expect(doctorSaidDrug("Ibuprofen 400", transcript)).toBe(false);
    expect(doctorSaidDrug("Azithral 500", transcript)).toBe(false);
  });
});

describe("doctorSaidLab", () => {
  it("accepts a test the doctor ordered, rejects others and patient-only mentions", () => {
    expect(doctorSaidLab("CBC", transcript)).toBe(true);
    expect(doctorSaidLab("cbc", transcript)).toBe(true);
    expect(doctorSaidLab("Dengue NS1 Antigen", transcript)).toBe(false);
    expect(doctorSaidLab("Liver function test", transcript)).toBe(false);
  });
});

describe("doctorSaidAdvice", () => {
  it("accepts advice whose key words the doctor said, tolerant of spelling", () => {
    expect(doctorSaidAdvice("Paani zyada piyo", transcript)).toBe(true);
    expect(doctorSaidAdvice("paani zyaada piyo", transcript)).toBe(true);
    expect(doctorSaidAdvice("aaram karo", transcript)).toBe(true);
  });
  it("rejects advice the doctor never said", () => {
    expect(doctorSaidAdvice("Complete bed rest", transcript)).toBe(false);
    expect(doctorSaidAdvice("Avoid oily food", transcript)).toBe(false);
  });
  it("ignores filtered and patient lines", () => {
    const t = [line("patient", "Avoid oily food"), { ...line("doctor", "Avoid oily food"), filtered: true }];
    expect(doctorSaidAdvice("Avoid oily food", t as TranscriptLine[])).toBe(false);
  });
});

describe("doctorSaidDiagnosis", () => {
  it("accepts a diagnosis the doctor said and rejects an invented one", () => {
    expect(doctorSaidDiagnosis("Viral fever", transcript)).toBe(true);
    expect(doctorSaidDiagnosis("Typhoid", transcript)).toBe(false);
    expect(doctorSaidDiagnosis("Dengue fever", transcript)).toBe(false);
  });
});
