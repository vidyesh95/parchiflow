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

## 3. Gemini speech recognition (opt-in, Chrome fallback)

**Status: built 13 Dec (finale day).** In **Auto**, when the server has a Gemini key
(`/api/health` → `stt: true`), the mic listens with `gemini-transcribe-live-1`. It detects Hindi,
Marathi and English by itself, primed with the drug names. A hand-picked language and the
interpreter's turns stay on Chrome. Any failure other than a refused microphone falls back to Chrome
within the same consult. Chrome is tried for 2 minutes before Gemini is tried again. The top bar
shows "Speech: ✦ Gemini" or "Speech: Chrome". Kill switch: `GEMINI_STT=off` on the server.

Probe (13 Dec, real API):

- **Token:** `POST v1beta/auth_tokens` with `bidiGenerateContentSetup` returns `{name}` in about
  0.5 s.
- **Setup:** `setupComplete` arrives about 1.3 s after the socket opens.
- **Speed:** each final arrives about 1.1 s after speech ends.
- **Hindi:** written in Devanagari with `languageCode: "hi"`.
- **Marathi:** "डॉक्टर, दोन दिवस पासून खूप ताप आहे…" with `languageCode: "mr"`.
- **English Rx:** in Latin script with punctuation ("Tab. Azithro 500 OD…"). The vocabulary turned a
  spoken "Dola 650" into "Dolo 650".

**Speaker separation is not available live** (Google's live-transcribe guide: diarization isn't
supported in Live sessions). Roles come from content instead. The local rule labels each line,
Gemini's `/api/analyze` speaker corrects it (✦ on the chip), and the doctor can tap the chip.
After the finale: run batch `gemini-transcribe-1` with diarization on the whole consult after "Done
parchi". It gives anonymous speaker ids that content maps to roles. It costs about ₹2.3 a
consult, and it can't separate one person speaking both roles.

### Why Chrome today

- The full demo must run with no API key. If speech recognition depended on a key and the quota or
  credit ran out mid-consult, the microphone would go dead.
- Gemini's streaming speech-to-text needs a WebSocket, short-lived tokens and an in-browser audio
  pipeline. The app has none of these yet, and Vercel functions can't hold a WebSocket open.
- It is billed per minute. Gemini is already used where it adds the most: understanding the
  transcript and translating.

### What Gemini adds

- Automatic language detection, including switching languages mid-sentence (Hinglish), with no
  language pick.
- A custom vocabulary (up to 1,000 terms, best at about 100): the brand and generic names from the
  drug database, such as Dolo 650, Pan-D and Azithral.
- Listed language codes: hi-IN, mr-IN, te-IN, kn-IN, gu-IN, ml-IN, bn-IN, en-IN. **Tamil is not
  listed**, so Chrome stays the path for Tamil.
- Cost: about $0.009 a minute, so about ₹2.3 for a 3-minute consult.

### API facts (Google's live-transcribe guide, read 12 Dec 2026)

- **Model.** The guide uses `gemini-transcribe-live-1`. The 3.5 model page names
  `gemini-3.5-transcribe-live`. Probe both and use whichever the key accepts.
- **Auth.** The server mints a single-use ephemeral token with `POST …/auth_tokens` (check v1alpha
  against v1beta), sending the key in the `x-goog-api-key` header. Fields: `uses: 1`,
  `newSessionExpireTime`, `expireTime`, and `liveConnectConstraints` to pin the model and config.
  The browser connects to `wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContentConstrained?access_token=…`.
  With a token, the plain `BidiGenerateContent` endpoint fails with close code 1008.
- **Setup message.**
  `{setup:{model, generationConfig:{responseModalities:["TEXT"]}, inputAudioTranscription:{languageCodes:[], customVocabulary:[…], mode:"VERBATIM"}}}`.
  An empty `languageCodes` turns on automatic detection.
- **Audio in.** 16-bit little-endian PCM, mono, 16 kHz, in 100 ms chunks:
  `{realtimeInput:{audio:{data:<base64>, mimeType:"audio/pcm;rate=16000"}}}`. Finish with
  `{realtimeInput:{audioStreamEnd:true}}`.
- **Text out.** Live captions arrive in `serverContent.interimInputTranscription.text` and finals in
  `serverContent.inputTranscription.text`. In VERBATIM mode each final is a new segment, so append
  it. (In SMART mode the final is the whole session so far, so replace instead.)
- **Limits.** 10 minutes per stream. No word timestamps and no speaker separation on the Live API.

### Design

1. **Token route.** `app/api/stt-token/route.ts` (POST).
    - Without a Gemini key, it returns `{ok:false}`.
    - Otherwise it applies `checkRateLimit` and `getClientIp` from `lib/llm/rate-limit.ts`, which
      also counts toward the hourly cap. Then it mints the token with `languageCodes: []`,
      `mode: "VERBATIM"` and about 100 drug names in `customVocabulary`.
    - It returns only `{ok, token, model, expiresAt}`. It never passes the key or provider error
      text to the browser.
    - `/api/health` gains `stt: boolean`.
2. **PCM helpers.**
    - `lib/audio/pcm16.ts` (pure functions): Float32 to Int16 with clamping, a linear resample
      fallback, and base64.
    - `public/worklets/pcm16-worklet.js` posts 1,600-sample (100 ms) chunks.
3. **Recognizer.** `lib/audio/gemini-recognizer.ts` implements the existing `Recognizer` interface
   (`lib/audio/speech-recognition.ts:11-24`).
    - `start()` fetches a token, then calls `getUserMedia` with echo cancellation, noise suppression
      and auto gain on. It creates `AudioContext({sampleRate:16000})`, loads the worklet, opens the
      socket, sends the setup message and streams the chunks.
    - It **skips chunks while `isAudioPlaying()`**, so ParchiFlow's own voice is never sent. That
      saves money too.
    - Interim text goes to `onInterim` and finals go to `onFinal(text, 0.9)`.
    - At 9 minutes it reconnects with a fresh token. `setLang` does nothing, because detection is
      automatic.
    - `stop()` sends `audioStreamEnd`, closes the socket, stops the tracks and closes the context.
    - If microphone permission is refused it calls `onError("denied")`. Any token or socket failure
      calls `onError("network")`.
4. **Seam and fallback.** `createRecognizer()` is called in one place, `hooks/useMicPipeline.ts:145`.
    - Add a `speechEngine: "chrome" | "gemini"` option there.
    - If Gemini fails with anything other than `denied`, rebuild once with Chrome and keep
      listening. Never show provider text.
    - The existing echo guard (`isEchoUtterance` in `lib/audio/tts.ts`) and the noise gate
      (`recentPeakDb` from `lib/audio/analyser.ts`) judge the final text, so they work unchanged.
5. **Toggle.** Add "Gemini speech (beta)" to the cockpit's Voice settings (`ParchiCockpit.tsx`).
    - It defaults to **off** and appears only when health reports `stt: true`.
    - A small chip shows "Speech: Gemini" or "Speech: Chrome".
    - Switching the toggle while the mic is on restarts the mic.
6. **Tests** (no network).
    - `pcm16`: clamping, resample length, base64 round trip.
    - The recognizer, with a fake WebSocket and a fake fetch:
        - interim and final text reach their callbacks;
        - a socket close before any transcript gives `network`;
        - `stop()` sends `audioStreamEnd`;
        - nothing is sent while TTS plays.
    - The route, with a mocked fetch: no key returns `{ok:false}`, the key is never in the
      response, and a provider 429 becomes `{ok:false}` with no provider text.

### Probe first (about 20 minutes, costs a few paise)

Write a scratch script that never prints the key. It should:

1. Mint a token.
2. Open the Constrained socket with each model id.
3. Convert a Gnani Hindi clip from `public/audio/` to 16 kHz s16le mono with ffmpeg, and stream it
   in 100 ms chunks.
4. Log the message shapes it gets back.

Go on only if a Hindi final arrives within 2 s and the model id and token endpoint are confirmed.
Time box the build at 2.5 hours. If it isn't solid by then, ship nothing; Chrome stays.

### Acceptance criteria

- [ ] With the toggle on, a Hinglish dictation fills the transcript, and the parchi rows match the
      Chrome path's.
- [ ] Killing the network mid-consult flips the chip to Chrome, listening continues, and no error
      text appears.
- [ ] With Read aloud on, ParchiFlow's own voice is never transcribed.
- [ ] Without a Gemini key, the toggle is hidden and the app behaves exactly as today.
- [ ] tsc, the full vitest run, and `pnpm eval` (37/37 with critical recall 13/13) still pass.

---

## Sources

- [Gemini 4 Live Translate (DataCamp)](https://www.datacamp.com/blog/gemini-4-live-translate)
- [Google launches Gemini 4 Live and Live Translate voice models](https://letsdatascience.com/news/google-launches-gemini-4-live-and-live-translate-voice-model-f61cde65)
- [Gemini 4 Live / Live Translate: availability and developer API](https://smartscope.blog/en/blog/gemini-4-live-live-translate-availability-developer-api-2026/)
- [Fluid, natural voice translation with Gemini 3.5 Live Translate (Google blog)](https://blog.google/innovation-and-ai/models-and-research/gemini-models/gemini-live-3-5-translate/)
- [Gemini 3.5 Live Translate speech-to-speech builder guide (ChatForest)](https://chatforest.com/builders-log/gemini-3-5-live-translate-speech-to-speech-70-languages-live-api-builder-guide/)
- [Live transcription with the Gemini Live API (Google)](https://ai.google.dev/gemini-api/docs/live-api/live-transcribe)
- [Gemini 3.5 Transcribe model page (Google)](https://ai.google.dev/gemini-api/docs/models/gemini-3.5-transcribe)
- [Intelligent transcription with Gemini 3.5 Transcribe (Google blog)](https://blog.google/innovation-and-ai/models-and-research/gemini-models/gemini-3-5-transcribe/)
