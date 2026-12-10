import type { TtsRequest } from "@/lib/contracts";

/**
 * Phrases pre-rendered by `pnpm tts:prewarm` into public/audio/<key>.mp3 so the live demo
 * plays them with zero API calls. Plain-node loadable: type-only imports, no `@/` at runtime.
 *
 * Literal copies of app-composed strings. lib/audio/__tests__/tts-phrases-drift.test.ts
 * recomputes them via composeExplain / findingPrompt and fails if the wording drifts.
 * After a wording change: update the literal here, then run `pnpm tts:prewarm`.
 */
export const TTS_PHRASES: TtsRequest[] = [
  // Spoken workflow prompts: keep in sync with lib/workflow/reducer.ts (a test enforces it).
  { text: "Prescription synced. Family instructions are ready in English.", lang: "en-IN" }, // COMMIT_PROMPT
  { text: "Prescription ready for your review, doctor.", lang: "en-IN" }, // REVIEW_PROMPT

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

  // Second Opinion, findingPrompt({ ruleId: "dengue-nsaid" }, "Ibuprofen"); reducer speaks it en-IN.
  {
    text: "Doctor, Ibuprofen may worsen bleeding in suspected dengue. Shall I drop it from the prescription?",
    lang: "en-IN",
  },
];
