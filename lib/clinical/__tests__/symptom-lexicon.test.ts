import { describe, expect, it } from "vitest";
import drugs from "@/data/drugs.json";
import lexiconData from "@/data/lexicon.json";
import { analyzeConversation, detectCommand, normalize, tokenize } from "@/lib/clinical";
import type { LexiconEntry } from "@/lib/clinical";

const ENTRIES = lexiconData as unknown as LexiconEntry[];
const SYMPTOMS = ENTRIES.filter((e) => e.category === "symptom");

function containsSequence(hay: string[], needle: string[]): boolean {
  if (needle.length === 0 || needle.length > hay.length) return false;
  for (let i = 0; i + needle.length <= hay.length; i++) {
    if (needle.every((tok, j) => hay[i + j] === tok)) return true;
  }
  return false;
}

/** "key" for a present symptom, "!key" for a negated one. */
function keysOf(text: string): string[] {
  const parse = analyzeConversation(text, "hi-IN", "patient");
  return parse.symptoms.map((s) => (s.negated ? `!${s.key}` : s.key)).toSorted();
}

describe("symptom lexicon data integrity", () => {
  it("has the expanded set of symptom keys", () => {
    const keys = new Set(SYMPTOMS.map((e) => e.key));
    const required = [
      // pre-existing keys must be unchanged
      "fever",
      "chills",
      "myalgia",
      "gastritis",
      "reflux",
      "pharyngitis",
      "sore_throat",
      "dizziness",
      "vomiting",
      "nausea",
      "diarrhoea",
      "cough",
      "headache",
      "retro_orbital",
      "rash",
      "bleeding",
      "dyspnoea",
      "diabetes_hx",
      "hypertension_hx",
      "abdominal_pain",
      "anorexia",
      "postprandial_pain",
      "runny_nose",
      "constipation",
      "weakness",
      "joint_pain",
      "chest_pain",
      "dysuria",
      // newly added
      "back_pain",
      "neck_pain",
      "shoulder_pain",
      "knee_pain",
      "muscle_cramps",
      "sprain_injury",
      "insomnia",
      "anxiety_stress",
      "low_mood",
      "palpitations",
      "syncope",
      "pedal_oedema",
      "ear_pain",
      "ear_discharge",
      "hearing_loss",
      "toothache",
      "mouth_ulcers",
      "conjunctivitis",
      "blurred_vision",
      "nasal_congestion",
      "sneezing",
      "wheeze",
      "dysphagia",
      "bloating",
      "indigestion",
      "loss_of_taste_smell",
      "blood_in_stool",
      "jaundice",
      "urinary_frequency",
      "hematuria",
      "pruritus",
      "skin_infection",
      "hair_fall",
      "vaginal_discharge",
      "irregular_periods",
      "painful_periods",
      "weight_loss",
      "weight_gain",
      "polydipsia",
      "night_sweats",
      "numbness_tingling",
      "tremor",
      "seizure",
      "confusion",
      "migraine",
      "dehydration",
      "animal_bite",
      "burn_injury",
    ];
    for (const k of required) expect(keys.has(k), `missing symptom key ${k}`).toBe(true);
  });

  it("every new key has Latin and Devanagari patterns", () => {
    const old = new Set([
      "fever",
      "chills",
      "myalgia",
      "gastritis",
      "reflux",
      "pharyngitis",
      "sore_throat",
      "dizziness",
      "vomiting",
      "nausea",
      "diarrhoea",
      "cough",
      "headache",
      "retro_orbital",
      "rash",
      "bleeding",
      "dyspnoea",
      "diabetes_hx",
      "hypertension_hx",
      "abdominal_pain",
      "anorexia",
      "postprandial_pain",
      "runny_nose",
      "constipation",
      "weakness",
      "joint_pain",
      "chest_pain",
      "dysuria",
    ]);
    for (const e of SYMPTOMS) {
      if (old.has(e.key ?? "")) continue;
      expect(
        e.patterns.some((p) => /[a-z]/i.test(p) && !/[ऀ-ॿ]/.test(p)),
        `${e.key} latin`,
      ).toBe(true);
      expect(
        e.patterns.some((p) => /[ऀ-ॿ]/.test(p)),
        `${e.key} devanagari`,
      ).toBe(true);
      expect(e.term.length).toBeGreaterThan(2);
      expect(e.key).toMatch(/^[a-z][a-z0-9_]*$/);
    }
  });

  it("symptom patterns are NFC and at least 3 characters", () => {
    for (const e of SYMPTOMS) {
      for (const p of e.patterns) {
        expect(p, `NFC: ${p}`).toBe(p.normalize("NFC"));
        expect(normalize(p).length, `too short: ${p}`).toBeGreaterThanOrEqual(3);
        expect(/[\u200b-\u200d\ufeff]/.test(p) ? p : "", `zero-width char in ${p}`).toBe("");
      }
    }
  });

  it("every pattern (after normalisation) is unique across lexicon entries with different keys", () => {
    // Same-key repeats (e.g. "high-grade fever" / "high grade fever") are harmless; cross-key clashes are not.
    // "retro orbital" is both a symptom and a doctor-prompt for the same key (pre-existing, same key).
    const seen = new Map<string, string>();
    const dupes: string[] = [];
    for (const e of ENTRIES) {
      for (const p of e.patterns) {
        const n = normalize(p);
        const owner = e.key ?? `${e.category}:${e.term}`;
        const prev = seen.get(n);
        if (prev !== undefined && prev !== owner) dupes.push(`"${p}" in ${owner} and ${prev}`);
        seen.set(n, owner);
      }
    }
    expect(dupes).toEqual([]);
  });

  it("symptom patterns are not repeated within the new keys", () => {
    const OLD = new Set(["fever", "chills", "retro_orbital"]);
    const repeats: string[] = [];
    for (const e of SYMPTOMS) {
      if (OLD.has(e.key ?? "")) continue;
      const seen = new Set<string>();
      for (const p of e.patterns) {
        const n = normalize(p);
        if (seen.has(n)) repeats.push(`"${p}" repeated in ${e.key}`);
        seen.add(n);
      }
    }
    expect(repeats).toEqual([]);
  });

  it("no symptom pattern equals or contains (as whole words) a drug alias", () => {
    const aliases = new Set<string>();
    for (const d of drugs as {
      aliases: string[];
      brand: string;
      generic: string;
      molecule: string;
    }[]) {
      for (const a of [...d.aliases, d.brand, d.molecule]) {
        const n = normalize(a);
        if (n.length >= 3) aliases.add(n);
      }
    }
    const hits: string[] = [];
    for (const e of SYMPTOMS) {
      for (const p of e.patterns) {
        const toks = tokenize(normalize(p));
        for (const a of aliases) {
          if (containsSequence(toks, tokenize(a)))
            hits.push(`"${p}" (${e.key}) contains drug alias "${a}"`);
        }
      }
    }
    expect(hits).toEqual([]);
  });

  it("no symptom pattern equals a non-symptom lexicon phrase or triggers a voice command", () => {
    const reserved = new Set<string>();
    for (const e of ENTRIES) {
      if (e.category !== "symptom") for (const p of e.patterns) reserved.add(normalize(p));
    }
    const hits: string[] = [];
    for (const e of SYMPTOMS) {
      for (const p of e.patterns) {
        // pre-existing: "retro orbital" is both a symptom and a doctor prompt for the same key
        if (reserved.has(normalize(p)) && normalize(p) !== "retro orbital")
          hits.push(`"${p}" (${e.key}) equals a non-symptom phrase`);
        const cmd = detectCommand(p);
        if (cmd) hits.push(`"${p}" (${e.key}) triggers command ${cmd.type}`);
      }
    }
    expect(hits).toEqual([]);
  });
});

describe("symptom chips for realistic utterances", () => {
  const CASES: [string, string, string[]][] = [
    [
      "Marathi: cough + back pain",
      "मला पाच दिवसांपासून खोकला आहे आणि पाठ खूप दुखते आहे",
      ["back_pain", "cough"],
    ],
    ["Hinglish: low back pain", "kamar mein bahut dard hai", ["back_pain"]],
    ["Marathi roman: back + knee", "kambar dukhte ani gudghe dukhtat", ["back_pain", "knee_pain"]],
    ["Marathi: kambar only", "कंबर दुखते", ["back_pain"]],
    ["English: stuffy nose + sinus", "I have a stuffy nose and sinus pain", ["nasal_congestion"]],
    ["Hinglish: pedal oedema", "pairon mein sujan hai", ["pedal_oedema"]],
    ["English: negated chest pain", "no chest pain", ["!chest_pain"]],
    ["Hinglish: negated abdominal pain", "pet dard nahi hai", ["!abdominal_pain"]],
    ["Hindi: neck + shoulder", "मुझे गर्दन में दर्द और कंधे में दर्द है", ["neck_pain", "shoulder_pain"]],
    ["English: knee pain", "My knee hurts when I climb stairs", ["knee_pain"]],
    [
      "Hinglish: insomnia + stress",
      "raat ko neend nahi aati aur bahut tension rehta hai",
      ["anxiety_stress", "insomnia"],
    ],
    ["Marathi: eye itching + red", "डोळ्यांना खाज सुटते आणि डोळे लाल आहेत", ["conjunctivitis"]],
    [
      "Hinglish: ear pain + hearing",
      "kaan mein dard hai aur kam sunai deta hai",
      ["ear_pain", "hearing_loss"],
    ],
    ["Hinglish: toothache", "daant mein dard hai", ["toothache"]],
    ["Hindi: mouth ulcers", "मुंह में छाले हैं", ["mouth_ulcers"]],
    ["Hinglish: blurred vision", "mujhe dhundhla dikhta hai", ["blurred_vision"]],
    [
      "Hindi: frequent urine + thirst",
      "बार बार पेशाब आता है और बहुत प्यास लगती है",
      ["polydipsia", "urinary_frequency"],
    ],
    ["Hinglish: burning urine", "peshab mein jalan hai", ["dysuria"]],
    ["Hinglish: blood in urine", "peshab mein khoon aa raha hai", ["hematuria"]],
    ["Hinglish: blood in stool", "latrine mein khoon aata hai", ["blood_in_stool"]],
    ["Hindi: yellow eyes", "आंखें पीली हो गई हैं", ["jaundice"]],
    ["Marathi: gas + indigestion", "पोटात गॅस होतो आणि जेवण पचत नाही", ["bloating", "indigestion"]],
    ["English: fainted", "I fainted yesterday", ["syncope"]],
    [
      "English: palpitations + sweating",
      "my heart racing and I am sweating a lot",
      ["excessive_sweating", "palpitations"],
    ],
    [
      "Marathi: weight loss + night sweats",
      "वजन कमी झाले आहे आणि रात्री घाम येतो",
      ["night_sweats", "weight_loss"],
    ],
    [
      "Hinglish: numbness + tingling",
      "haath pair sunn ho jate hain aur jhunjhuni hoti hai",
      ["numbness_tingling"],
    ],
    ["Hinglish: tremor", "mere haath kaanpte hain", ["tremor"]],
    ["Hinglish: dog bite", "kutte ne kata hai", ["animal_bite"]],
    ["Marathi: burn", "गरम पाण्याने हात भाजला", ["burn_injury"]],
    [
      "Hinglish: negated vomiting + gas",
      "ulti nahi hai, pet mein gas hai",
      ["!vomiting", "bloating"],
    ],
    [
      "Hinglish: fever + haemoptysis",
      "bukhar hai aur khansi mein khoon aa raha hai",
      ["fever", "hemoptysis"],
    ],
    [
      "Hinglish: white discharge + periods",
      "safed pani jata hai aur periods irregular hain",
      ["irregular_periods", "vaginal_discharge"],
    ],
    ["Hinglish: painful periods", "periods mein bahut dard hota hai", ["painful_periods"]],
    ["Marathi roman: dysphagia", "mala jevan gilayla tras hoto", ["dysphagia"]],
    [
      "English: sore throat + swallowing",
      "I have a sore throat and difficulty swallowing",
      ["dysphagia", "sore_throat"],
    ],
    ["Hinglish: taste + smell", "swad nahi aata aur smell nahi aati", ["loss_of_taste_smell"]],
    ["Hinglish: migraine (not plain headache)", "mujhe aadha sir dard hota hai", ["migraine"]],
    ["Hinglish: hair fall", "baal bahut jhadte hain", ["hair_fall"]],
    ["Hinglish: fits", "bacche ko fits aate hain", ["seizure"]],
    ["English: wheeze + cough", "wheezing and cough since morning", ["cough", "wheeze"]],
    ["Hinglish: itching", "bahut khujli ho rahi hai", ["pruritus"]],
    ["Regression: fever + body ache", "tez bukhar aur badan dard", ["fever", "myalgia"]],
    ["Regression: weakness", "doctor sahib bahut thakan hai", ["weakness"]],
  ];

  it.each(CASES)("%s", (_name, text, expected) => {
    expect(keysOf(text)).toEqual(expected.toSorted());
  });
});
