import type { TtsRequest } from "@/lib/contracts";
// @ts-ignore TS5097: plain node needs the explicit .ts extension
import { SCENARIOS } from "./scenarios.ts";
import type { Scenario } from "./scenarios.ts";
// @ts-ignore TS5097
import { patientVoiceRole } from "./voices.ts";

/**
 * Phrases pre-rendered by `pnpm tts:prewarm` into public/audio/<key>.mp3 so the live demo
 * plays them with zero API calls. Plain-node loadable: type-only `@/` imports, relative
 * `.ts` imports for runtime values.
 *
 * Three groups:
 *  - role-less Family Explainer chunks (legacy Shivani key, used by /explain);
 *  - role "assistant" prompts: literal copies of every reducer `speak` effect the 3 featured
 *    demos produce (lib/audio/__tests__/tts-coverage.test.ts plays them and fails on a gap);
 *  - simulator lines, computed by simulatorPhrases() below (doctor/patient/mother/child voices),
 *    for the featured demos and the "More languages" demos.
 * After a wording change: update the literal here, then run `pnpm tts:prewarm`.
 */
const A = (text: string): TtsRequest => ({ text, lang: "en-IN", role: "assistant" });

export const TTS_PHRASES: TtsRequest[] = [
  // ---- Assistant (role "assistant", en-IN as the reducer emits it) ----------------------------
  // Stage A of the hold: misheard-medicine confirmation (misheardPrompt, line 2 = "Dola" -> Dolo 650). ramesh-stage.
  A("Doctor, I may have misheard line 2. Did you mean Dolo 650?"),
  // Stage B: Second Opinion question once the Rx is settled, findingPrompt({ ruleId: "dengue-nsaid" },
  // "Ibuprofen", Paracetamol already on the Rx). ramesh-stage.
  A(
    "Doctor, Ibuprofen may worsen bleeding in suspected dengue. Paracetamol already covers the fever. Shall I drop Ibuprofen?",
  ),
  // Second Opinion question for a 6-year-old on Ciprofloxacin with diarrhoea: fq-child's zinc alternative. child-mother.
  A(
    "Doctor, Ciprofloxacin is not recommended for a 6-year-old. Shall I replace it with Zinc 20 mg for 14 days?",
  ),
  // LASA look-alike question (flag.prompt). marathi-clinic.
  A("Doctor, did you mean Azithromycin 500mg or Erythromycin?"),
  // ackFor(accept) when the rule's alternative (paracetamol) is already on the Rx. ramesh-stage.
  A("Dropped. Paracetamol stays for fever."),
  // ackFor(accept) when fq-child's conditional alternative (zinc, 14 days) replaced the row. child-mother.
  A("Swapped. Zinc 20 mg, once a day for 14 days."),
  // ackFor(accept) with the rule's ackHint (fq-child without diarrhoea). Not in a featured demo; still spoken live.
  A("Dropped. If an antibiotic is needed, choose a non-quinolone."),
  // ackFor(accept) when the rule's alternative replaced the row (swap). Not in a featured demo; live-mic fallback.
  A("Swapped. Paracetamol 650, three times a day."),
  // commitPrompt(lang): Hindi (ramesh-stage, child-mother), Marathi (marathi-clinic), English
  // (also the COMMIT_PROMPT that useVoiceWorkflow prewarms at load).
  A("Prescription synced. Family instructions are ready in Hindi."),
  A("Prescription synced. Family instructions are ready in Marathi."),
  A("Prescription synced. Family instructions are ready in English."),
  A("Prescription synced. Family instructions are ready in Kannada."),
  A("Prescription synced. Family instructions are ready in Tamil."),
  A("Prescription synced. Family instructions are ready in Telugu."),
  A("Prescription synced. Family instructions are ready in Gujarati."),
  A("Prescription synced. Family instructions are ready in Malayalam."),

  // "More languages" demos (data/scenarios.ts, more: true).
  // gujarati-allergy: misheard Panto, recorded penicillin allergy, drop with hint, reminder.
  A("Doctor, I may have misheard line 2. Did you mean Pan 40 or Pan-D 40?"),
  A(
    "Doctor, Amoxicillin clavulanate conflicts with the recorded allergy. Shall I drop it from the prescription?",
  ),
  A("Dropped. If an antibiotic is needed, choose a non-penicillin."),
  A("Doctor, Amoxicillin clavulanate is still on hold."),
  // malayalam-diabetic: look-alike Glycomate, dengue swap (ack shared with the live Marathi test).
  A("Doctor, did you mean Metformin 500mg or Metronidazole?"),
  A(
    "Doctor, Ibuprofen may worsen bleeding in suspected dengue. Shall I replace it with Paracetamol 650?",
  ),
  // telugu-throat: stewardship warning overridden by voice.
  A("Understood. Azithromycin stays; your reason is logged."),
  // REVIEW_PROMPT (silence countdown; also prewarmed by useVoiceWorkflow) and START_PROMPT (mic start).
  A("Prescription ready for your review, doctor."),
  A("Listening, doctor."),
  // reminderPrompt(drug), spoken once if a question sits unanswered for 15 s.
  A("Doctor, Ibuprofen is still on hold."),
  A("Doctor, Ciprofloxacin is still on hold."),

  // ---- Family Explainer (role-less, legacy Shivani key; /explain page) -------------------------
  // Family Explainer, stage demo fragment p=dengue&l=hi&m=dolo-650:tds:5:af
  // (composeExplain(decodeExplain(fragment)).spokenChunks, single chunk).
  {
    text: "डेंगू की आशंका। आपकी दवाइयाँ। Dolo 650: बुखार और दर्द के लिए। सुबह-दोपहर-रात, खाने के बाद, 5 दिन तक। इनमें से कोई भी लक्षण दिखे तो तुरंत अस्पताल जाएँ: मसूड़ों या नाक से खून आना; काले रंग का मल या मल में खून; पेट में तेज़ दर्द; बार-बार उल्टी होना, कुछ भी पेट में न टिकना; बहुत नींद आना, सुस्ती या बेचैनी; हाथ-पैर ठंडे और चिपचिपे पड़ना।",
    lang: "hi-IN",
  },

  // Family Explainer, stage demo fragment p=dengue&l=mr&m=dolo-650:tds:5:af
  {
    text: "डेंग्यूची शक्यता. तुमची औषधे. Dolo 650: ताप आणि दुखण्यासाठी. सकाळ-दुपार-रात्री, जेवणानंतर, 5 दिवस. यापैकी कोणतेही लक्षण दिसल्यास लगेच रुग्णालयात जा: हिरड्या किंवा नाकातून रक्त येणे; काळ्या रंगाची शौच किंवा शौचातून रक्त जाणे; पोटात तीव्र दुखणे; वारंवार उलट्या होणे, पोटात काहीही न टिकणे; खूप झोप येणे, सुस्ती किंवा अस्वस्थता; हात-पाय थंड आणि चिकट पडणे.",
    lang: "mr-IN",
  },

  // Family Explainer, stage demo fragment p=dengue&l=en&m=dolo-650:tds:5:af
  {
    text: "Suspected dengue. Your medicines. Dolo 650: For fever and pain. Morning-afternoon-night, after food, for 5 days. Go to a hospital right away if you notice any of these: Bleeding from the gums or nose; Black-coloured stools or blood in stools; Severe pain in the belly; Repeated vomiting, unable to keep anything down; Unusual sleepiness, weakness or restlessness; Cold and clammy hands and feet.",
    lang: "en-IN",
  },
];

/**
 * Every line the simulator speaks for the featured and "More languages" scenarios, mirroring hooks/useSimulator.ts
 * playLine: noise lines are never spoken; doctor lines use role "doctor", patient lines
 * patientVoiceRole(scenario.patient, line.role); text and lang are the scenario line's own. A doctor
 * line with `interp` also emits the interpreter phrase (role "interpreter", the patient's lang).
 */
export function simulatorPhrases(scenarios: readonly Scenario[] = SCENARIOS): TtsRequest[] {
  const out: TtsRequest[] = [];
  const seen = new Set<string>();
  for (const s of scenarios) {
    if (!s.featured && !s.more) continue;
    for (const line of s.lines) {
      if (line.noise) continue;
      const role = line.speaker === "doctor" ? "doctor" : patientVoiceRole(s.patient, line.role);
      const id = `${line.text}|${line.lang}|${role}`;
      if (!seen.has(id)) {
        seen.add(id);
        out.push({ text: line.text, lang: line.lang, role });
      }
      if (line.speaker === "doctor" && line.interp) {
        const iid = `${line.interp}|${s.patient.lang}|interpreter`;
        if (!seen.has(iid)) {
          seen.add(iid);
          out.push({ text: line.interp, lang: s.patient.lang, role: "interpreter" });
        }
      }
    }
  }
  return out;
}
