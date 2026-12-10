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
  id:
    | "ramesh-stage"
    | "child-mother"
    | "marathi-clinic"
    | "fever-hinglish"
    | "gastric-marathi"
    | "noisy-lasa"
    | "kannada-dengue"
    | "tamil-child"
    | "telugu-throat"
    | "gujarati-allergy"
    | "malayalam-diabetic";
  /** Shown as a card in the simulator bar (in array order). Others stay as test fixtures / extras. */
  featured?: boolean;
  /** Shown under "More languages" in the simulator bar (in array order). */
  more?: boolean;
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
    featured: true,
    title: "▶ Stage demo",
    subtitle: "Ramesh: ParchiFlow confirms a misheard Dolo, then asks about Ibuprofen in suspected dengue, synced",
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
      // Bleeding red-flag question: closes the dengue "ask about bleeding" nudge (raises no finding).
      { speaker: "doctor", lang: "en-IN", text: "Masoodon se khoon, ya kaala potty?", delayMs: 2400 },
      { speaker: "patient", lang: "hi-IN", text: "Nahi sir, aisa kuch nahi.", delayMs: 2000 },
      { speaker: "doctor", lang: "en-IN", text: "Write parchi.", delayMs: 2200 },
      // "Dola" is a deliberate mishearing of Dolo: ParchiFlow asks which medicine was meant first.
      {
        speaker: "doctor",
        lang: "en-IN",
        text: "Diagnosis viral fever. Tab Ibuprofen 400 BD for 3 days khane ke baad. Tab Dola 650 TDS for 5 days khane ke baad.",
        delayMs: 2000,
      },
      // ParchiFlow asks "Did you mean Dolo 650?"; useSimulator waits for the assistant to finish before each answer plays.
      { speaker: "doctor", lang: "en-IN", text: "Haan, Dolo 650.", delayMs: 1200 },
      // Then "Shall I drop Ibuprofen?"
      { speaker: "doctor", lang: "en-IN", text: "Haan, hata do.", delayMs: 1200 },
      { speaker: "doctor", lang: "en-IN", text: "Advise CBC and Dengue NS1 test.", delayMs: 2200 },
      { speaker: "doctor", lang: "en-IN", text: "Done parchi", delayMs: 2400 },
    ],
  },
  {
    id: "child-mother",
    featured: true,
    title: "Child + mother",
    subtitle: "Mother and child speak in their own voices; ParchiFlow offers zinc instead of Ciplox for a 6-year-old, doctor accepts",
    patient: {
      name: "Ananya Kulkarni",
      age: 6,
      sex: "F",
      weightKg: 18,
      abhaId: "91-5502-3318-7740",
      phone: "+91 98221 33445",
      lang: "hi-IN",
    },
    lines: [
      { speaker: "doctor", lang: "en-IN", text: "ParchiFlow, naya patient", delayMs: 800 },
      {
        speaker: "patient",
        role: "parent",
        lang: "hi-IN",
        text: "Doctor sahab, isko do din se bukhar hai aur loose motion ho rahe hain.",
        delayMs: 2200,
      },
      { speaker: "doctor", lang: "en-IN", text: "Ulti ho rahi hai? Din mein kitni baar loose motion?", delayMs: 2400 },
      {
        speaker: "patient",
        role: "parent",
        lang: "hi-IN",
        text: "Ulti nahi hai, din mein chaar paanch baar loose motion.",
        delayMs: 2200,
      },
      {
        speaker: "patient",
        role: "child",
        lang: "hi-IN",
        text: "Mumma, pet mein dard ho raha hai.",
        delayMs: 1800,
      },
      { speaker: "doctor", lang: "en-IN", text: "Write parchi.", delayMs: 2200 },
      {
        speaker: "doctor",
        lang: "en-IN",
        text: "Diagnosis acute gastroenteritis. Syp Calpol 250 TDS for 3 days khane ke baad. Tab Ciplox 500 BD for 5 days. ORS SOS after every loose motion.",
        delayMs: 2000,
      },
      { speaker: "doctor", lang: "en-IN", text: "Haan, badal do.", delayMs: 1200 },
      { speaker: "doctor", lang: "en-IN", text: "Done parchi", delayMs: 2400 },
    ],
  },
  {
    id: "marathi-clinic",
    featured: true,
    title: "Marathi clinic · noisy",
    subtitle: "Marathi consult over crowd noise; look-alike Azithromycin question, doctor answers by voice",
    patient: {
      name: "Sunita Patil",
      age: 68,
      sex: "F",
      abhaId: "91-7731-6402-1198",
      phone: "+91 98900 44556",
      lang: "mr-IN",
    },
    lines: [
      { speaker: "doctor", lang: "en-IN", text: "ParchiFlow, naya patient", delayMs: 800 },
      { speaker: "patient", lang: "en-IN", text: "...[crowd chatter]...", delayMs: 1200, noise: CHATTER },
      {
        speaker: "patient",
        lang: "mr-IN",
        text: "Doctor, don divas pasun khup taap ahe ani khokla yeto.",
        delayMs: 2000,
      },
      { speaker: "patient", lang: "en-IN", text: "...[crowd chatter]...", delayMs: 1000, noise: FAN },
      { speaker: "doctor", lang: "en-IN", text: "Ghasa dukhto ka? Ulti hui kya?", delayMs: 2200 },
      { speaker: "patient", lang: "mr-IN", text: "Ho doctor, ghasa dukhto ahe.", delayMs: 1800 },
      { speaker: "doctor", lang: "en-IN", text: "Write parchi.", delayMs: 2000 },
      {
        speaker: "doctor",
        lang: "en-IN",
        text: "Diagnosis pharyngitis. Tab Azithro 500 OD for 3 days khane ke baad.",
        delayMs: 1800,
      },
      { speaker: "doctor", lang: "en-IN", text: "Azithromycin.", delayMs: 1200 },
      { speaker: "doctor", lang: "en-IN", text: "Done parchi", delayMs: 2200 },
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

  // ---- More languages (simulator "More" row). Patient speaks their language in its own script;
  // the doctor asks one question in it and dictates in English. Every assistant line these play
  // is pre-rendered (lib/audio/__tests__/tts-coverage.test.ts). Script: docs/language-demos.md.
  {
    id: "kannada-dengue",
    more: true,
    title: "ಕನ್ನಡ Kannada · fever",
    subtitle: "Doctor asks in Kannada and uses the bleeding nudge; misheard Dolo confirmed, Ibuprofen dropped, tests ordered",
    patient: {
      name: "Manjunath Gowda",
      age: 42,
      sex: "M",
      weightKg: 72,
      abhaId: "91-5521-8830-4127",
      phone: "+91 98450 23817",
      lang: "kn-IN",
    },
    lines: [
      { speaker: "doctor", lang: "en-IN", text: "ParchiFlow, new patient", delayMs: 800 },
      { speaker: "patient", lang: "en-IN", text: "...[crowd chatter]...", delayMs: 1000, noise: CHATTER },
      { speaker: "patient", lang: "kn-IN", text: "ಡಾಕ್ಟರ್, ನಾಲ್ಕು ದಿನದಿಂದ ತುಂಬಾ ಜ್ವರ, ಮೈ ಕೈ ನೋವು.", delayMs: 1800 },
      { speaker: "doctor", lang: "kn-IN", text: "ತಲೆನೋವು ಇದೆಯಾ? ಕಣ್ಣಿನ ಹಿಂದೆ ನೋವು ಇದೆಯಾ?", delayMs: 2400 },
      { speaker: "patient", lang: "kn-IN", text: "ಹೌದು ಡಾಕ್ಟರ್, ತಲೆನೋವು ಇದೆ, ಕಣ್ಣಿನ ಹಿಂದೆ ನೋವು ಇದೆ.", delayMs: 2000 },
      { speaker: "doctor", lang: "kn-IN", text: "ಒಸಡಿನಿಂದ ರಕ್ತ ಬರುತ್ತಾ? ಕಪ್ಪು ಮಲ ಆಗುತ್ತಾ?", delayMs: 2400 },
      { speaker: "patient", lang: "kn-IN", text: "ಇಲ್ಲ ಡಾಕ್ಟರ್, ಅಂಥದ್ದೇನೂ ಇಲ್ಲ.", delayMs: 2000 },
      { speaker: "doctor", lang: "en-IN", text: "Write parchi.", delayMs: 2200 },
      {
        speaker: "doctor",
        lang: "en-IN",
        text: "Diagnosis viral fever. Tab Ibuprofen 400 BD for 3 days after food. Tab Dola 650 TDS for 5 days after food.",
        delayMs: 1800,
      },
      { speaker: "doctor", lang: "en-IN", text: "Yes, Dolo 650.", delayMs: 1200 },
      { speaker: "doctor", lang: "en-IN", text: "Yes, drop it.", delayMs: 1200 },
      { speaker: "doctor", lang: "en-IN", text: "Advise CBC and Dengue NS1 test.", delayMs: 2200 },
      { speaker: "doctor", lang: "en-IN", text: "Done parchi", delayMs: 2400 },
    ],
  },
  {
    id: "tamil-child",
    more: true,
    title: "தமிழ் Tamil · child",
    subtitle: "Mother explains in Tamil; Ciprofloxacin for a 6-year-old swapped for Zinc by voice",
    patient: {
      name: "Kavin Murugan",
      age: 6,
      sex: "M",
      weightKg: 19,
      abhaId: "91-3308-7716-2245",
      phone: "+91 94440 56172",
      lang: "ta-IN",
    },
    lines: [
      { speaker: "doctor", lang: "en-IN", text: "ParchiFlow, new patient", delayMs: 800 },
      {
        speaker: "patient",
        role: "parent",
        lang: "ta-IN",
        text: "டாக்டர், இவனுக்கு ரெண்டு நாளா காய்ச்சல், வயிற்றுப்போக்கு இருக்கு.",
        delayMs: 1800,
      },
      { speaker: "doctor", lang: "ta-IN", text: "வாந்தி இருக்கா? ஒரு நாளைக்கு எத்தனை தடவை போகுது?", delayMs: 2400 },
      {
        speaker: "patient",
        role: "parent",
        lang: "ta-IN",
        text: "வாந்தி இல்லை டாக்டர், ஒரு நாளைக்கு நாலு அஞ்சு தடவை போகுது.",
        delayMs: 2000,
      },
      { speaker: "patient", role: "parent", lang: "ta-IN", text: "வயிறு வலிக்குதுன்னு அழறான் டாக்டர்.", delayMs: 1600 },
      { speaker: "doctor", lang: "en-IN", text: "Write parchi.", delayMs: 2200 },
      {
        speaker: "doctor",
        lang: "en-IN",
        text: "Diagnosis acute gastroenteritis. Syp Calpol 250 TDS for 3 days after food. Tab Ciplox 500 BD for 5 days. ORS SOS after every loose motion.",
        delayMs: 1800,
      },
      { speaker: "doctor", lang: "en-IN", text: "Yes, change it.", delayMs: 1200 },
      { speaker: "doctor", lang: "en-IN", text: "Done parchi", delayMs: 2400 },
    ],
  },
  {
    id: "telugu-throat",
    more: true,
    title: "తెలుగు Telugu · sore throat",
    subtitle: "Look-alike Azithromycin question; a line deleted and the antibiotic warning overridden by voice",
    patient: {
      name: "Lakshmi Reddy",
      age: 35,
      sex: "F",
      weightKg: 58,
      abhaId: "91-6620-1984-7731",
      phone: "+91 99490 31265",
      lang: "te-IN",
    },
    lines: [
      { speaker: "doctor", lang: "en-IN", text: "ParchiFlow, new patient", delayMs: 800 },
      { speaker: "patient", lang: "te-IN", text: "డాక్టర్ గారు, రెండు రోజులుగా గొంతు నొప్పి, దగ్గు ఉంది.", delayMs: 1800 },
      { speaker: "doctor", lang: "te-IN", text: "జ్వరం ఉందా? ఆయాసం ఉందా?", delayMs: 2200 },
      { speaker: "patient", lang: "te-IN", text: "కొంచెం జ్వరం ఉంది, ఆయాసం లేదు.", delayMs: 1800 },
      { speaker: "doctor", lang: "en-IN", text: "Write parchi.", delayMs: 2200 },
      {
        speaker: "doctor",
        lang: "en-IN",
        text: "Diagnosis pharyngitis. Tab Azithro 500 OD for 3 days after food. Tab Levocet 5 HS for 5 days.",
        delayMs: 1800,
      },
      { speaker: "doctor", lang: "en-IN", text: "Azithromycin.", delayMs: 1200 },
      { speaker: "doctor", lang: "en-IN", text: "Delete line 2.", delayMs: 2000 },
      { speaker: "doctor", lang: "en-IN", text: "Override because tonsils have pus.", delayMs: 2000 },
      { speaker: "doctor", lang: "en-IN", text: "Done parchi", delayMs: 2400 },
    ],
  },
  {
    id: "gujarati-allergy",
    more: true,
    title: "ગુજરાતી Gujarati · allergy",
    subtitle: "Recorded penicillin allergy catches Augmentin; misheard Panto confirmed; antibiotic re-added by voice",
    patient: {
      name: "Hasmukh Patel",
      age: 58,
      sex: "M",
      weightKg: 76,
      allergies: ["penicillin"],
      abhaId: "91-2217-5590-8814",
      phone: "+91 98250 47713",
      lang: "gu-IN",
    },
    lines: [
      { speaker: "doctor", lang: "en-IN", text: "ParchiFlow, new patient", delayMs: 800 },
      {
        speaker: "patient",
        lang: "gu-IN",
        text: "ડૉક્ટર સાહેબ, ત્રણ દિવસથી ગળામાં દુખાવો છે અને તાવ આવે છે.",
        delayMs: 1800,
      },
      { speaker: "doctor", lang: "gu-IN", text: "ગળવામાં તકલીફ થાય છે? ખાંસી છે?", delayMs: 2200 },
      { speaker: "patient", lang: "gu-IN", text: "હા, ગળવામાં તકલીફ થાય છે, ખાંસી નથી.", delayMs: 1800 },
      { speaker: "doctor", lang: "en-IN", text: "Write parchi.", delayMs: 2200 },
      {
        speaker: "doctor",
        lang: "en-IN",
        text: "Diagnosis acute tonsillitis. Tab Augmentin 625 BD for 5 days after food. Tab Panto 40 OD for 5 days before food.",
        delayMs: 1800,
      },
      { speaker: "doctor", lang: "en-IN", text: "Yes, Pan 40.", delayMs: 1200 },
      { speaker: "doctor", lang: "en-IN", text: "Yes, drop it.", delayMs: 1200 },
      { speaker: "doctor", lang: "en-IN", text: "Add Tab Azithral 500 OD for 3 days after food.", delayMs: 2200 },
      { speaker: "doctor", lang: "en-IN", text: "Done parchi", delayMs: 2400 },
    ],
  },
  {
    id: "malayalam-diabetic",
    more: true,
    title: "മലയാളം Malayalam · diabetic",
    subtitle: "Look-alike Glycomet question; Ibuprofen swapped for Paracetamol in suspected dengue; tests ordered",
    patient: {
      name: "Annamma Joseph",
      age: 64,
      sex: "F",
      weightKg: 61,
      abhaId: "91-8843-0067-3392",
      phone: "+91 94470 82614",
      lang: "ml-IN",
    },
    lines: [
      { speaker: "doctor", lang: "en-IN", text: "ParchiFlow, new patient", delayMs: 800 },
      { speaker: "patient", lang: "en-IN", text: "...[crowd chatter]...", delayMs: 1000, noise: FAN },
      {
        speaker: "patient",
        lang: "ml-IN",
        text: "ഡോക്ടർ, അഞ്ചു ദിവസമായി പനിയും ദേഹം മുഴുവൻ വേദനയും ഉണ്ട്.",
        delayMs: 1800,
      },
      { speaker: "doctor", lang: "ml-IN", text: "തലവേദന ഉണ്ടോ? കണ്ണിന്റെ പുറകിൽ വേദന ഉണ്ടോ?", delayMs: 2400 },
      {
        speaker: "patient",
        lang: "ml-IN",
        text: "ഉണ്ട് ഡോക്ടർ, തലവേദനയും കണ്ണിന്റെ പുറകിൽ വേദനയും ഉണ്ട്.",
        delayMs: 2000,
      },
      { speaker: "doctor", lang: "en-IN", text: "Write parchi.", delayMs: 2200 },
      {
        speaker: "doctor",
        lang: "en-IN",
        text: "Diagnosis suspected dengue. Tab Brufen 400 TDS for 3 days after food. Tab Glycomate 500 BD for 30 days after food.",
        delayMs: 1800,
      },
      { speaker: "doctor", lang: "en-IN", text: "Glycomet.", delayMs: 1200 },
      { speaker: "doctor", lang: "en-IN", text: "Yes, change it.", delayMs: 1200 },
      { speaker: "doctor", lang: "en-IN", text: "Advise CBC and Dengue NS1 test.", delayMs: 2200 },
      { speaker: "doctor", lang: "en-IN", text: "Done parchi", delayMs: 2400 },
    ],
  },
];
