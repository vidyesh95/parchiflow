import type { LangCode, PatientInfo } from "@/lib/clinical/types";

export type ScenarioLine = {
  speaker: "doctor" | "patient";
  lang: LangCode;
  text: string;
  delayMs: number;
  /** Ambient-noise line: peakDb is below the default -60 dB gate and must be dropped by the UI. */
  noise?: { peakDb: number; label: string };
  /** Who is actually talking on the patient side (child consults): picks the voice + transcript label. */
  role?: "parent" | "child";
};

export type Scenario = {
  id: "ramesh-stage" | "fever-hinglish" | "gastric-marathi" | "noisy-lasa";
  title: string;
  subtitle: string;
  patient: PatientInfo;
  lines: ScenarioLine[];
};

const CHATTER = { peakDb: -71, label: "Ceiling fan + crowd chatter" };
const FAN = { peakDb: -66, label: "Ceiling fan + crowd chatter" };

/**
 * Every scenario ends with "Done parchi", the doctor's explicit sign-off, which
 * syncs the parchi (silence alone only asks for review). The LASA
 * scenario first plays safety hold -> resolve -> delete -> add line by line.
 */

export const SCENARIOS: Scenario[] = [
  // Source of truth for the 3-minute pitch script — change the deck/video script if you change these lines.
  {
    id: "ramesh-stage",
    title: "▶ Stage demo",
    subtitle: "Ramesh: Second Opinion catches Ibuprofen in suspected dengue, accept, sync",
    patient: {
      name: "Ramesh Kumar",
      age: 34,
      sex: "M",
      abhaId: "91-4417-2093-5581",
      phone: "+91 98200 11223",
      lang: "hi-IN",
    },
    lines: [
      { speaker: "doctor", lang: "en-IN", text: "ParchiFlow, naya patient", delayMs: 800 },
      {
        speaker: "patient",
        lang: "hi-IN",
        text: "Doctor sahab, chaar din se tez bukhar hai aur badan toot raha hai.",
        delayMs: 2200,
      },
      { speaker: "doctor", lang: "en-IN", text: "Sir dard ya aankhon mein dard?", delayMs: 2600 },
      {
        speaker: "patient",
        lang: "hi-IN",
        text: "Haan sir, sir mein dard hai aur aankhon ke peeche bhi dard hai.",
        delayMs: 2400,
      },
      { speaker: "doctor", lang: "en-IN", text: "Write parchi.", delayMs: 2200 },
      {
        speaker: "doctor",
        lang: "en-IN",
        text: "Diagnosis viral fever. Tab Ibuprofen 400 BD for 3 days khane ke baad. Tab Dolo 650 TDS for 5 days khane ke baad.",
        delayMs: 2000,
      },
      { speaker: "doctor", lang: "en-IN", text: "Accept.", delayMs: 6500 },
      { speaker: "doctor", lang: "en-IN", text: "Advise CBC and Dengue NS1 test.", delayMs: 2200 },
      { speaker: "doctor", lang: "en-IN", text: "Done parchi", delayMs: 2400 },
    ],
  },
  {
    id: "fever-hinglish",
    title: "Fever - Hinglish",
    subtitle: "Dengue nudges, regional instructions, generic savings, review then confirm",
    patient: {
      name: "Ramesh Kumar",
      age: 34,
      sex: "M",
      abhaId: "91-4417-2093-5581",
      phone: "+91 98200 11223",
      lang: "hi-IN",
    },
    lines: [
      { speaker: "doctor", lang: "en-IN", text: "ParchiFlow, naya patient", delayMs: 800 },
      {
        speaker: "patient",
        lang: "hi-IN",
        text: "Doctor sahib, teen din se tez bukhar hai aur badan toot raha hai.",
        delayMs: 2200,
      },
      { speaker: "doctor", lang: "en-IN", text: "Koi ulti ya pet dard? BP check kiya?", delayMs: 2600 },
      { speaker: "patient", lang: "hi-IN", text: "Ulti nahi hai, sir mein dard hai.", delayMs: 2200 },
      { speaker: "doctor", lang: "en-IN", text: "Write parchi.", delayMs: 2200 },
      {
        speaker: "doctor",
        lang: "en-IN",
        text: "Diagnosis viral fever. Tab Dolo 650 TDS for 5 days khane ke baad. Cap Pan-D 40 OD subah khali pet for 5 days. Advise CBC and Dengue NS1 test.",
        delayMs: 2000,
      },
      { speaker: "doctor", lang: "en-IN", text: "Done parchi", delayMs: 2200 },
    ],
  },
  {
    id: "gastric-marathi",
    title: "Gastric - Marathi",
    subtitle: "Marathi symptom idioms, red-flag nudges, H. pylori lab, Marathi instructions",
    patient: {
      name: "Sunita Patil",
      age: 46,
      sex: "F",
      abhaId: "91-7731-6402-1198",
      phone: "+91 98900 44556",
      lang: "mr-IN",
    },
    lines: [
      { speaker: "doctor", lang: "en-IN", text: "ParchiFlow, naya patient", delayMs: 800 },
      {
        speaker: "patient",
        lang: "mr-IN",
        text: "Doctor, don divas pasun potat jaljal hote ani ambat dhekar yetat.",
        delayMs: 2400,
      },
      { speaker: "doctor", lang: "en-IN", text: "Koi dard ki goli leti hain? Ulti hui kya?", delayMs: 2600 },
      { speaker: "patient", lang: "mr-IN", text: "Jevan zalyavar jast tras hoto.", delayMs: 2200 },
      {
        speaker: "doctor",
        lang: "en-IN",
        text: "Prescription likho. Diagnosis acid peptic disease. Tab Pan 40 OD subah khali pet for 14 days. Tab Digene TDS khane ke baad for 7 days. Advise H pylori test.",
        delayMs: 2400,
      },
      { speaker: "doctor", lang: "en-IN", text: "Done parchi", delayMs: 2200 },
    ],
  },
  {
    id: "noisy-lasa",
    title: "Noisy clinic - LASA + overdose",
    subtitle: "Noise gate, look-alike azithromycin prompt, paracetamol overdose, voice fixes",
    patient: {
      name: "Anita Sharma",
      age: 41,
      sex: "F",
      abhaId: "91-2208-9976-3340",
      phone: "+91 99870 77889",
      lang: "hi-IN",
    },
    lines: [
      { speaker: "doctor", lang: "en-IN", text: "ParchiFlow, naya patient", delayMs: 800 },
      { speaker: "patient", lang: "en-IN", text: "...[crowd chatter]...", delayMs: 1200, noise: CHATTER },
      {
        speaker: "patient",
        lang: "hi-IN",
        text: "Doctor sahib, teen din se khansi hai aur gale mein kharash hai.",
        delayMs: 1800,
      },
      { speaker: "patient", lang: "en-IN", text: "...[crowd chatter]...", delayMs: 1000, noise: FAN },
      { speaker: "doctor", lang: "en-IN", text: "Koi bukhar? Saans phoolna?", delayMs: 2000 },
      { speaker: "patient", lang: "en-IN", text: "...[crowd chatter]...", delayMs: 900, noise: CHATTER },
      { speaker: "patient", lang: "hi-IN", text: "Bukhar nahi hai, gala baith gaya hai.", delayMs: 1800 },
      { speaker: "doctor", lang: "en-IN", text: "Write parchi.", delayMs: 2000 },
      {
        speaker: "doctor",
        lang: "en-IN",
        text: "Diagnosis pharyngitis. Tab Azithro 500 OD for 3 days. Tab Paracetamol 2000 TDS for 3 days.",
        delayMs: 1800,
      },
      // safety hold: LASA prompt (line 1) + overdose prompt (line 2)
      { speaker: "doctor", lang: "en-IN", text: "Azithromycin 500", delayMs: 4200 },
      { speaker: "doctor", lang: "en-IN", text: "Line 2 hatao", delayMs: 3000 },
      { speaker: "doctor", lang: "en-IN", text: "Tab Dolo 650 TDS for 3 days", delayMs: 2200 },
      { speaker: "doctor", lang: "en-IN", text: "Done parchi", delayMs: 2200 },
    ],
  },
];
