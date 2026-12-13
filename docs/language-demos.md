# Language demos: English, Kannada, Tamil, Telugu, Gujarati, Malayalam (+ the interpreter)

Six extra simulator demos, each about 40–60 s: one in English, one per language. The patient (or
mother) speaks their own language in its own script. The doctor asks in **English**, and
ParchiFlow's **interpreter** (a female voice, so you can tell it from the doctor) says the question
to the patient in their language. Every patient line shows its **English translation** under it
for the doctor (EN pill); every interpreted question shows the patient-language text under it
(🔊 pill, pulses while it plays). The doctor dictates in English, the way most Indian OPDs work.

The same interpreter runs in the three main demos: Stage and Child (Hindi), Marathi clinic
(Marathi). Translations are display-only: the clinical engine reads only what was actually said. Every demo ends with the parchi synced, the family instructions in
the patient's language, and the verifier at **Verified ✓ n/n**. All of them play with **zero API
calls** (every voice line is pre-recorded), so they work offline on stage.

Each is replayed line by line through the real engine in
`lib/workflow/__tests__/language-demos.test.ts`.

## How to play one

1. Cockpit, simulator bar → **More languages (6)** → pick a card. _Read aloud (TTS)_ on.
2. Speed **1x** for a judge, **2x** if they just want to see it run.
3. When it ends: point at the **regional instructions** card (in the patient's script), the
   **WhatsApp** card, scan the **QR** → `/explain` page in that language → **Listen**.

The language pill flips by itself from the first patient line (script detection); no setting needed.
Read aloud OFF: translations still show, the interpreter just doesn't speak.

## What each one shows

| Demo                           | Patient                                             | Shows                                                                                                                                                                                                                                                                                                                                                |
| ------------------------------ | --------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **English · sore throat**      | Rohan Mehta, 29 M                                   | Doctor and patient both in English (no interpreter) · **look-alike** "Azithro" → "Azithromycin or Erythromycin?" · **misheard** "Dola" → "Did you mean Dolo 650?" · antibiotic-for-sore-throat card → **override by voice** ("tonsils have pus") → logged · instructions in English                                                                  |
| **ಕನ್ನಡ Kannada · fever**       | Manjunath Gowda, 42 M, Bengaluru                    | Crowd noise filtered · Kannada symptoms with duration · dengue on top · doctor asks in English, **interpreter asks in Kannada**, uses the **bleeding nudge** (Asked ✓) · **misheard drug** "Dola" → "Did you mean Dolo 650?" · **Second Opinion**: Ibuprofen in dengue, "Paracetamol already covers the fever" → dropped · suggested tests ordered ✓ |
| **தமிழ் Tamil · child**         | Kavin Murugan, 6 M, 19 kg; mother speaks            | Parent voice · Tamil symptoms · **age rule**: Ciprofloxacin for a 6-year-old → **swap to Zinc** by voice ("Yes, change it.")                                                                                                                                                                                                                         |
| **తెలుగు Telugu · sore throat** | Lakshmi Reddy, 35 F                                 | **Look-alike drug**: "Azithro" → "Azithromycin or Erythromycin?" · antibiotic-for-sore-throat card (major: shown, not spoken) · **delete a line by voice** · **override by voice with a reason** ("tonsils have pus") → logged                                                                                                                       |
| **ગુજરાતી Gujarati · allergy**  | Hasmukh Patel, 58 M, **penicillin allergy** on file | **Misheard** "Panto" → "Pan 40 or Pan-D 40?" · **recorded allergy** catches Augmentin → dropped with a hint · doctor **adds** Azithral by voice                                                                                                                                                                                                      |
| **മലയാളം Malayalam · diabetic** | Annamma Joseph, 64 F, on metformin                  | Crowd noise · Malayalam symptoms · **look-alike** "Glycomate" → "Metformin or Metronidazole?" · Ibuprofen in suspected dengue → **swap to Paracetamol 650** · tests ordered                                                                                                                                                                          |

## The lines, with meaning

### English · sore throat

| Who        | Says                                                                                                                           |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------ |
| Doctor     | ParchiFlow, new patient                                                                                                        |
| Patient    | Doctor, I've had a sore throat for three days, with fever and a bad cough.                                                     |
| Doctor     | Any breathlessness? Any trouble swallowing?                                                                                    |
| Patient    | No breathlessness, but it hurts to swallow.                                                                                    |
| Doctor     | Write parchi. → Diagnosis acute pharyngitis. Tab Azithro 500 OD for 3 days after food. Tab Dola 650 TDS for 3 days after food. |
| ParchiFlow | Doctor, did you mean Azithromycin 500mg or Erythromycin?                                                                       |
| Doctor     | Azithromycin.                                                                                                                  |
| ParchiFlow | Doctor, I may have misheard line 2. Did you mean Dolo 650?                                                                     |
| Doctor     | Yes, Dolo 650.                                                                                                                 |
| Doctor     | Override because tonsils have pus.                                                                                             |
| ParchiFlow | Understood. Azithromycin stays; your reason is logged.                                                                         |
| Doctor     | Done parchi                                                                                                                    |
| ParchiFlow | Prescription synced. Family instructions are ready in English.                                                                 |

### The interpreter in the three main demos

| Demo                   | Doctor asks                                    | Interpreter says                                    |
| ---------------------- | ---------------------------------------------- | --------------------------------------------------- |
| Stage (Hindi)          | Any headache, or pain behind the eyes?         | सिर में दर्द है? आँखों के पीछे दर्द होता है?                  |
| Stage (Hindi)          | Any bleeding from the gums, or black stools?   | मसूड़ों से खून आता है? या काली पॉटी होती है?               |
| Child + mother (Hindi) | Is she vomiting? How many loose motions a day? | क्या उल्टी हो रही है? दिन में कितनी बार लूज़ मोशन हो रहे हैं? |
| Marathi clinic         | Any sore throat? Any vomiting?                 | घसा दुखतो का? उलटी झाली का?                          |

Voice commands stay as the doctor says them ("Haan, hata do", "Haan, badal do"): the interpreter
only voices questions to the patient.

### ಕನ್ನಡ Kannada · fever

| Who            | Says                                                                                                                       | Meaning                                      |
| -------------- | -------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------- |
| Doctor         | ParchiFlow, new patient                                                                                                    |                                              |
| Patient        | ಡಾಕ್ಟರ್, ನಾಲ್ಕು ದಿನದಿಂದ ತುಂಬಾ ಜ್ವರ, ಮೈ ಕೈ ನೋವು.                                                                                     | Doctor, high fever for four days, body ache. |
| Doctor         | Any headache? Any pain behind the eyes?                                                                                    |                                              |
| Interpreter    | ತಲೆನೋವು ಇದೆಯಾ? ಕಣ್ಣಿನ ಹಿಂದೆ ನೋವು ಇದೆಯಾ?                                                                                             | (same question, in the patient's language)   |
| Patient        | ಹೌದು ಡಾಕ್ಟರ್, ತಲೆನೋವು ಇದೆ, ಕಣ್ಣಿನ ಹಿಂದೆ ನೋವು ಇದೆ.                                                                                      | Yes, headache, and pain behind the eyes.     |
| Doctor (nudge) | Any bleeding from the gums? Any black stools?                                                                              |                                              |
| Interpreter    | ಒಸಡಿನಿಂದ ರಕ್ತ ಬರುತ್ತಾ? ಕಪ್ಪು ಮಲ ಆಗುತ್ತಾ?                                                                                         | (same question, in the patient's language)   |
| Patient        | ಇಲ್ಲ ಡಾಕ್ಟರ್, ಅಂಥದ್ದೇನೂ ಇಲ್ಲ.                                                                                                     | No doctor, nothing like that.                |
| Doctor         | Write parchi. → Diagnosis viral fever. Tab Ibuprofen 400 BD for 3 days after food. Tab Dola 650 TDS for 5 days after food. |                                              |
| ParchiFlow     | Doctor, I may have misheard line 2. Did you mean Dolo 650?                                                                 |                                              |
| Doctor         | Yes, Dolo 650.                                                                                                             |                                              |
| ParchiFlow     | Doctor, Ibuprofen may worsen bleeding in suspected dengue. Paracetamol already covers the fever. Shall I drop Ibuprofen?   |                                              |
| Doctor         | Yes, drop it.                                                                                                              |                                              |
| ParchiFlow     | Dropped. Paracetamol stays for fever.                                                                                      |                                              |
| Doctor         | Advise CBC and Dengue NS1 test. → Done parchi                                                                              |                                              |
| ParchiFlow     | Prescription synced. Family instructions are ready in Kannada.                                                             |                                              |

### தமிழ் Tamil · child

| Who         | Says                                                                                                                                                       | Meaning                                                   |
| ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| Doctor      | ParchiFlow, new patient                                                                                                                                    |                                                           |
| Mother      | டாக்டர், இவனுக்கு ரெண்டு நாளா காய்ச்சல், வயிற்றுப்போக்கு இருக்கு.                                                                                                         | Doctor, he has had fever for two days, and loose motions. |
| Doctor      | Any vomiting? How many times a day?                                                                                                                        |                                                           |
| Interpreter | வாந்தி இருக்கா? ஒரு நாளைக்கு எத்தனை தடவை போகுது?                                                                                                                  | (same question, in the patient's language)                |
| Mother      | வாந்தி இல்லை டாக்டர், ஒரு நாளைக்கு நாலு அஞ்சு தடவை போகுது.                                                                                                           | No vomiting, four or five times a day.                    |
| Mother      | வயிறு வலிக்குதுன்னு அழறான் டாக்டர்.                                                                                                                               | He cries that his stomach hurts.                          |
| Doctor      | Write parchi. → Diagnosis acute gastroenteritis. Syp Calpol 250 TDS for 3 days after food. Tab Ciplox 500 BD for 5 days. ORS SOS after every loose motion. |                                                           |
| ParchiFlow  | Doctor, Ciprofloxacin is not recommended for a 6-year-old. Shall I replace it with Zinc 20 mg for 14 days?                                                 |                                                           |
| Doctor      | Yes, change it.                                                                                                                                            |                                                           |
| ParchiFlow  | Swapped. Zinc 20 mg, once a day for 14 days.                                                                                                               |                                                           |
| Doctor      | Done parchi                                                                                                                                                |                                                           |
| ParchiFlow  | Prescription synced. Family instructions are ready in Tamil.                                                                                               |                                                           |

### తెలుగు Telugu · sore throat

| Who         | Says                                                                                                          | Meaning                                        |
| ----------- | ------------------------------------------------------------------------------------------------------------- | ---------------------------------------------- |
| Doctor      | ParchiFlow, new patient                                                                                       |                                                |
| Patient     | డాక్టర్ గారు, రెండు రోజులుగా గొంతు నొప్పి, దగ్గు ఉంది.                                                                     | Doctor, sore throat for two days, and a cough. |
| Doctor      | Any fever? Any breathlessness?                                                                                |                                                |
| Interpreter | జ్వరం ఉందా? ఆయాసం ఉందా?                                                                                           | (same question, in the patient's language)     |
| Patient     | కొంచెం జ్వరం ఉంది, ఆయాసం లేదు.                                                                                      | A little fever, no breathlessness.             |
| Doctor      | Write parchi. → Diagnosis pharyngitis. Tab Azithro 500 OD for 3 days after food. Tab Levocet 5 HS for 5 days. |                                                |
| ParchiFlow  | Doctor, did you mean Azithromycin 500mg or Erythromycin?                                                      |                                                |
| Doctor      | Azithromycin. → Delete line 2. → Override because tonsils have pus.                                           |                                                |
| ParchiFlow  | Understood. Azithromycin stays; your reason is logged.                                                        |                                                |
| Doctor      | Done parchi                                                                                                   |                                                |
| ParchiFlow  | Prescription synced. Family instructions are ready in Telugu.                                                 |                                                |

### ગુજરાતી Gujarati · allergy

| Who         | Says                                                                                                                             | Meaning                                                    |
| ----------- | -------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| Doctor      | ParchiFlow, new patient                                                                                                          |                                                            |
| Patient     | ડૉક્ટર સાહેબ, ત્રણ દિવસથી ગળામાં દુખાવો છે અને તાવ આવે છે.                                                                                | Doctor, my throat has hurt for three days and I get fever. |
| Doctor      | Any trouble swallowing? Any cough?                                                                                               |                                                            |
| Interpreter | ગળવામાં તકલીફ થાય છે? ઉધરસ છે?                                                                                                      | (same question, in the patient's language)                 |
| Patient     | હા, ગળવામાં તકલીફ થાય છે, ખાંસી નથી.                                                                                                | Yes, it hurts to swallow; no cough.                        |
| Doctor      | Write parchi. → Diagnosis acute tonsillitis. Tab Augmentin 625 BD for 5 days after food. Tab Panto 40 OD for 5 days before food. |                                                            |
| ParchiFlow  | Doctor, I may have misheard line 2. Did you mean Pan 40 or Pan-D 40?                                                             |                                                            |
| Doctor      | Yes, Pan 40.                                                                                                                     |                                                            |
| ParchiFlow  | Doctor, Amoxicillin clavulanate conflicts with the recorded allergy. Shall I drop it from the prescription?                      |                                                            |
| Doctor      | Yes, drop it.                                                                                                                    |                                                            |
| ParchiFlow  | Dropped. If an antibiotic is needed, choose a non-penicillin.                                                                    |                                                            |
| Doctor      | Add Tab Azithral 500 OD for 3 days after food. → Done parchi                                                                     |                                                            |
| ParchiFlow  | Prescription synced. Family instructions are ready in Gujarati.                                                                  |                                                            |

### മലയാളം Malayalam · diabetic

| Who         | Says                                                                                                                               | Meaning                                                 |
| ----------- | ---------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------- |
| Doctor      | ParchiFlow, new patient                                                                                                            |                                                         |
| Patient     | ഡോക്ടർ, അഞ്ചു ദിവസമായി പനിയും ദേഹം മുഴുവൻ വേദനയും ഉണ്ട്.                                                                                     | Doctor, fever for five days and pain all over the body. |
| Doctor      | Any headache? Any pain behind the eyes?                                                                                            |                                                         |
| Interpreter | തലവേദന ഉണ്ടോ? കണ്ണിന്റെ പുറകിൽ വേദന ഉണ്ടോ?                                                                                              | (same question, in the patient's language)              |
| Patient     | ഉണ്ട് ഡോക്ടർ, തലവേദനയും കണ്ണിന്റെ പുറകിൽ വേദനയും ഉണ്ട്.                                                                                      | Yes doctor, headache and pain behind the eyes.          |
| Doctor      | Write parchi. → Diagnosis suspected dengue. Tab Brufen 400 TDS for 3 days after food. Tab Glycomate 500 BD for 30 days after food. |                                                         |
| ParchiFlow  | Doctor, did you mean Metformin 500mg or Metronidazole?                                                                             |                                                         |
| Doctor      | Glycomet.                                                                                                                          |                                                         |
| ParchiFlow  | Doctor, Ibuprofen may worsen bleeding in suspected dengue. Shall I replace it with Paracetamol 650?                                |                                                         |
| Doctor      | Yes, change it.                                                                                                                    |                                                         |
| ParchiFlow  | Swapped. Paracetamol 650, three times a day.                                                                                       |                                                         |
| Doctor      | Advise CBC and Dengue NS1 test. → Done parchi                                                                                      |                                                         |
| ParchiFlow  | Prescription synced. Family instructions are ready in Malayalam.                                                                   |                                                         |

## Live mic in these languages

Language dropdown → pick **ಕನ್ನಡ / தமிழ் / తెలుగు / ગુજરાતી / മലയാളം**; Chrome then transcribes that
language in its own script, and dictation switches to English by itself. Speak the patient and
doctor lines above. "ParchiFlow, new patient" keeps the picked language for the next patient.
If "Write parchi" isn't caught, press **W**; "Done parchi", press **D**.

### Live interpreter

Optional; needs internet + a Gemini key. Doctor speaks English, patient speaks their language.

1. **New Patient**, then pick the patient's language in the dropdown (e.g. **ಕನ್ನಡ**). New Patient resets it to Auto, so pick it after.
2. **Interpreter** is on by default (next to the language picker); it starts once you pick the language. Two buttons appear: **Doctor · English** / **Patient · ಕನ್ನಡ**; press **T** to switch turns. The mic listens in whoever's language is selected.
3. Doctor turn: ask in English, e.g. _"Do you have fever? Any headache or body pain?"_ About a second later the Kannada appears under your line (🔊) and the interpreter (female voice) says it. The mic ignores everything while she speaks, then it flips to **Patient** by itself.
4. Patient turn: the patient answers in Kannada → their line in Kannada, English under it (EN), symptoms on the board.
5. Press **T** to take the turn back, ask the next question. For the parchi: press **W** (or say "Write parchi" on your turn) and dictate in English as usual.

- Commands ("Write parchi", "naya patient", "haan, hata do") are never interpreted. A doctor already speaking the patient's language (e.g. Hinglish to a Hindi patient) is not repeated.
- No Gemini / no internet: nothing is translated or spoken; the consult itself works as usual. The command bar (Wispr Flow) goes through the interpreter too.

Quick live script (Kannada): Doctor _"Do you have fever? Any headache or body pain?"_ → Patient _"ಹೌದು ಡಾಕ್ಟರ್, ಮೂರು ದಿನದಿಂದ ಜ್ವರ ಇದೆ, ತಲೆನೋವು ಕೂಡ ಇದೆ."_ → **T** → Doctor _"Any bleeding from the gums?"_ → Patient _"ಇಲ್ಲ ಡಾಕ್ಟರ್."_ → **W** → dictate → **D**.

## If a judge asks

- **"Who wrote the translations?"** Instruction strings and symptom words are ours, reviewed for the
  demo; a native-speaking clinician should review them before real use (same as the Hindi/Marathi
  packs). The clinical rules never depend on the language: they run on the structured parchi.
- **"The doctor doesn't speak Kannada. Now what?"** That's the point of the interpreter: the
  doctor asks in English, ParchiFlow says it to the patient in Kannada, and the patient's answer
  shows in English under the line. Doctors routinely cross state lines: a Mumbai or Delhi doctor
  posted in Bengaluru or rural Karnataka hits a language wall on day one. With ParchiFlow the
  doctor speaks English, the patient hears Hindi or Kannada, and the record stays structured.
- **"Is the translation live?"** On the mic, yes: the **Interpreter** is on by default, just pick the language (see above). Gemini
  Flash translates each utterance in about a second, and the mic is locked while the interpreter
  speaks so it never hears itself. In the simulator demos the translations are scripted, so they
  play offline.
- **"Does the doctor have to speak English?"** No: questions in the patient's language are read
  too on the live mic (the nudges tick ✓ from Kannada/Malayalam questions). Drug dictation stays in English because
  that's how brand names, doses and frequencies are spoken in every Indian OPD.
