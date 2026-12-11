# Future improvements

Planned after the finale (13 Dec 2026). The first item is the product owner's stated requirement;
the rest came out of live testing on 11 Dec.

---

## 1. Automatic interpreter: the patient's language is detected, never picked

### What we want
- The doctor speaks English; the patient speaks their own language (Hindi, Marathi, Kannada, Tamil,
  Telugu, Gujarati, Malayalam, and beyond).
- **The interpreter detects the patient's language by itself.** The doctor never selects a
  language, never presses a turn button, and never says which language the patient speaks.
- Both directions, spoken aloud:
  - The doctor's English question is spoken to the patient in the patient's language.
  - The patient's answer is shown and spoken to the doctor in English.
- The clinical copilot keeps working on everything said: symptom timeline, AI nudges,
  differentials, Second Opinion, dictation, safety checks, and synced output.
- Family instructions, WhatsApp, and the `/explain` QR page come out in the detected language
  automatically.

### Why the finale build doesn't do this
The finale build uses Chrome's Web Speech recogniser. It listens in **one language at a time** and
**cannot identify which language is being spoken**. In Auto it listens in English: Hinglish comes
through, but Marathi or Kannada speech turns into English-sounding garbage ("Diagnoses", "Wireless").

Live interpreter as shipped (commit `5c9a2e8`):
- The doctor picks the patient's language once per patient. It carries over with "ParchiFlow, new
  patient".
- The interpreter is on by default and starts as soon as a language is picked.
- A Doctor / Patient turn toggle (**T**) restarts the recogniser in that speaker's language.
- Gemini Flash (text) translates each utterance; Gnani (Shivani) speaks the doctor's question.
- A time-gated mic lock stops the mic from transcribing the interpreter.
- Simulator demos use scripted translations, so they run offline.

### Proposed approach: Gemini 4 Live Translate
Google released **Gemini 4 Live Translate** on 2 Dec 2026, the successor to Gemini 3.5 Live
Translate (9 Jun 2026). It is a streaming speech-to-speech model in the Gemini Live API.

Reported capabilities:
- 70+ languages.
- Automatic detection of the spoken language.
- First translation in under 2 seconds (Google's claim).

**Before building, verify against Google's API docs:** the exact model ID, the session config
fields (target language, echo options), whether input/output transcription text is returned,
whether the detected source language is reported, pricing, and quotas. Third-party guides
disagree on some of these.

Design sketch:
1. **Auth.** A server route mints short-lived Live API ephemeral tokens. The browser connects to
   the Live API WebSocket directly with that token. Reasons:
   - The `GEMINI_API_KEY` must stay server-side.
   - Vercel serverless functions can't hold a WebSocket open.
2. **Audio in.** Capture the mic through an AudioWorklet as 16 kHz PCM, with
   `getUserMedia` echo cancellation on. Reuse the noise-gate meter that already exists.
3. **Two directions.** Each Live Translate session has one target language.
   - **Session A (patient → doctor):** target English, source auto-detected.
   - **Session B (doctor → patient):** target = the language session A detected.
   - **Routing:** English speech goes to session B, anything else to session A. That replaces
     the turn toggle, with the toggle kept as a manual override.
4. **Audio out.** Play the 24 kHz output through the existing TTS scheduler (`lib/audio/tts.ts`):
   - The caption shows "Interpreter ▸ ಕನ್ನಡ".
   - The transcript 🔊 sub-line pulses.
   - Speak windows and the mic lock keep the recogniser from hearing the interpreter.
5. **Text for the clinical engine.** The symptom, nudge, differential, safety, and dictation
   engines run on text. Options, in order of preference:
   - (a) Live API input/output transcription, if this model returns it.
   - (b) Once the language is detected, switch the Web Speech recogniser to that language for the
     patient (today's pipeline, just automatic).
   - (c) Gemini text transcription of the buffered utterance.

   Translations stay display-only (`TranscriptLine.translation`), as now, so they never feed
   clinical analysis.
6. **Detected language becomes patient language.** Add a third `patientLangSource`,
   `"detected"`, next to `auto` and `manual`. It locks after one or two confident patient
   utterances, and the doctor can still override it from the dropdown. Regional instructions,
   WhatsApp, and `/explain` follow it.
7. **Fallbacks, never shown as errors.** If there's no key, no internet, a quota limit, or a
   model failure, fall back to:
   - first, today's flow (manual pick + Gemini text + Gnani);
   - then, no interpreter at all.

   The consult itself always works, with zero keys.

### Risks to plan for
- **Close languages and accents.** Hindi vs Marathi, and strong accents, can be misdetected
  mid-conversation. Mitigations:
  - lock the detected language once confident;
  - show it on the pill ("detected: मराठी") with one-tap correction;
  - never switch language on a single short utterance.
- **Privacy (DPDP Act).** Patient audio leaves the device for Google. This needs:
  - patient consent or notice;
  - no audio retention on our side;
  - status-only logs (as `/api/translate` does today);
  - a review of the API's data-use terms.
- **Echo.** The interpreter's voice comes out of the same room speaker.
  - Keep the time-gated mic lock.
  - Keep `stripEchoPrefix`: Chrome merges a prompt with the doctor's reply.
  - Prefer a headset or lav mic in clinics.
- **Cost and latency per consult.** Measure real per-minute cost and end-to-end delay in a noisy
  OPD before rollout. One unverified report gives about $0.037/min.

### Acceptance criteria
- [ ] The doctor never touches a language control. The patient's language is detected from their
      first one or two sentences for all 8 languages on a recorded test set (native speakers, OPD
      noise).
- [ ] Doctor's English question → patient hears it in their language. Patient's answer → doctor
      sees and hears English.
- [ ] Symptom timeline, AI nudges, differentials, and Second Opinion fill from the patient's speech,
      as they do in the simulator demos.
- [ ] Commands ("Write parchi", "Done parchi", "naya patient", "haan, hata do") and dictation are
      never translated or re-spoken.
- [ ] A doctor already speaking the patient's language (e.g. Hinglish to a Hindi patient) is not
      re-spoken.
- [ ] The mic never transcribes the interpreter's voice.
- [ ] With no key or no internet, the consult still runs end to end and no provider error is ever
      shown.
- [ ] Instructions, WhatsApp, and `/explain` come out in the detected language.

### On stage (until it ships)
"Next we move the interpreter to Gemini 4 Live Translate: speech to speech, it detects the
patient's language by itself, so the doctor doesn't even pick it."

---

## 2. Quick wins seen in live testing (11 Dec)

- **Hindi/Hinglish interpreter in Auto mode.** Chrome's English recogniser already understands
  Hinglish, so the interpreter could run for Hindi with no language pick and no turn toggle, with
  the speaker read from the text as today. About 25 minutes of work; a stepping stone to item 1.
- **One sign-off button.** "Confirm & Sync" and "Done parchi" both sync the parchi, which confuses
  doctors. Merge them into one button that also shows why it's blocked when a safety question is
  open.
- **Chopped live dictation.** The recogniser split one prescription into
  "And" / "Prescription" / "Dollar 650" / "10 milligram". During DICTATING, join finals that arrive
  within about 1.5 s before parsing, so a drug, its strength, and its frequency stay together.
- **Prompt merged into the doctor's words.** `stripEchoPrefix` (commit `b241956`) handles the
  prompt arriving first. Still to do: the reverse case, where the doctor speaks and then the
  prompt starts.
- **Language from registration.** If the front desk records the patient's language at intake,
  the next patient's language can be set before the consult starts. A good fallback for item 1.
- **Clinical language review.** Instruction strings, symptom words, and the interpreter's medical
  phrasing need review by native-speaking clinicians before real use.

## Sources
- [Gemini 4 Live Translate (DataCamp)](https://www.datacamp.com/blog/gemini-4-live-translate)
- [Google launches Gemini 4 Live and Live Translate voice models](https://letsdatascience.com/news/google-launches-gemini-4-live-and-live-translate-voice-model-f61cde65)
- [Gemini 4 Live / Live Translate: availability and developer API](https://smartscope.blog/en/blog/gemini-4-live-live-translate-availability-developer-api-2026/)
- [Fluid, natural voice translation with Gemini 3.5 Live Translate (Google blog)](https://blog.google/innovation-and-ai/models-and-research/gemini-models/gemini-live-3-5-translate/)
- [Gemini 3.5 Live Translate speech-to-speech builder guide (ChatForest)](https://chatforest.com/builders-log/gemini-3-5-live-translate-speech-to-speech-70-languages-live-api-builder-guide/)
