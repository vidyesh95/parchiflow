import { describe, expect, it } from "vitest";
import { analyzeConversation } from "@/lib/clinical/lexicon";

/**
 * Interpreter demos: the doctor asks in English. Each question must register as asked (so the AI
 * nudge ticks) and must never put a symptom in the patient's chips.
 */
const QUESTIONS: [string, string[]][] = [
  ["Any headache, or pain behind the eyes?", ["headache", "retro_orbital"]],
  ["Any bleeding from the gums, or black stools?", ["bleeding", "black_stool"]],
  ["Any bleeding from the gums? Any black stools?", ["bleeding", "black_stool"]],
  ["Is she vomiting? How many loose motions a day?", ["vomiting"]],
  ["Any sore throat? Any vomiting?", ["sore_throat", "vomiting"]],
  ["Any vomiting? How many times a day?", ["vomiting"]],
  ["Any fever? Any breathlessness?", ["fever", "dyspnoea"]],
  ["Any trouble swallowing? Any cough?", ["dysphagia", "cough"]],
  ["Any breathlessness? Any trouble swallowing?", ["dyspnoea", "dysphagia"]],
];

describe("doctor's English questions", () => {
  for (const [q, keys] of QUESTIONS) {
    it(`"${q}" asks ${keys.join(", ")} and adds no symptom`, () => {
      const r = analyzeConversation(q, "en-IN", "doctor");
      expect(r.askedKeys).toEqual(expect.arrayContaining(keys));
      expect(r.symptoms).toEqual([]);
    });
  }
});
