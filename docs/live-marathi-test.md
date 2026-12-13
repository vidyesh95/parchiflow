# Live mic test: Marathi patient (all features)

Two short consults with one person playing both doctor and patient. Every line below has been
played through the engine exactly as the mic feeds it (`lib/workflow/__tests__/live-marathi.test.ts`),
so if a line misbehaves live, the cause is what the speech recogniser heard, not the script.

**Consult A (about 2 min):** Marathi symptoms, doctor/patient labels, duration, dengue on the board,
AI nudges used, misheard drug confirmed, Second Opinion with a swap, suggested tests, synced, Marathi
instructions, elderly context.
**Consult B (about 1 min):** "naya patient" by voice, look-alike drug question, delete a line by voice,
stewardship warning overridden by voice with a reason, synced.

## Setup (once)

1. Chrome, `http://localhost:3000`. Headset or earphones if you have them (otherwise keep the
   speaker volume low; the echo filter ignores ParchiFlow's own voice).
2. **Read aloud (TTS)** ON, Mute OFF. Noise gate **Clinic** (or **Stage** in a noisy room).
3. Click **New Patient**, then the **Elderly 68F** chip (Sunita Patil, 68).
4. Language dropdown: change **Auto** to **मराठी**. The recogniser now writes Marathi in Devanagari.
   During dictation it switches to English by itself.
   **Turn the Interpreter switch OFF** for this script: here the doctor asks in Marathi. (With the
   interpreter on, the doctor speaks English: use `docs/live-interpreter-marathi.md` instead.)
5. Click the mic (**Tap to start**) and allow it. ParchiFlow says _"Listening, doctor."_: **wait until it
   finishes** before you speak, or its voice gets mixed into your first line.
6. Check the language pill reads **मराठी**, not Auto. In Auto the recogniser listens in English and
   Marathi speech is lost (you'll see English words like "Diagnoses", "Wireless" instead).
7. Don't say "naya patient" here: the patient is already set. Start with line A1.

How to speak: one line at a time, then pause about a second until it shows in the transcript with
the right badge (**Patient** / **Doctor**). When ParchiFlow asks something, **wait until it finishes**,
then answer. Questions in these consults aren't pre-recorded, so they use the live voice or the
browser's English voice. The caption shows them either way.

## Consult A: fever, dengue, Sunita Patil 68F

| #   | Who     | Say                                                                                                                                  | Meaning                                  | You should see / hear                                                                                                                                        |
| --- | ------- | ------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1   | Patient | **डॉक्टर, मला चार दिवसांपासून खूप ताप आहे आणि सगळं अंग दुखतं.** _(Doctor, mala chaar divsanpasun khup taap aahe aani sagla anga dukhta.)_     | Fever 4 days, body ache                  | **Patient** badge; chips Fever ×4 days (high-grade), Body ache; Dengue / Viral fever on the board; pill **detected: मराठी**                                  |
| 2   | Doctor  | **डोकं दुखतं का? डोळ्यामागे दुखतं का?** _(Dokka dukhta ka? Dolyamage dukhta ka?)_                                                           | Headache? Pain behind the eyes?          | **Doctor** badge; nudge "behind-the-eyes pain" → **Asked ✓**                                                                                                 |
| 3   | Patient | **हो, डोकं दुखतं आणि डोळ्यामागे पण दुखतं.** _(Ho, dokka dukhta aani dolyamage pan dukhta.)_                                                 | Yes, both                                | Headache + retro-orbital chips; **Dengue: High**; Suggested tests: CBC · Dengue NS1 Antigen                                                                  |
| 4   | Doctor  | **हिरड्यांतून रक्त येतं का? अंगावर पुरळ आहे का?** _(Hirdyantun rakta yeta ka? Angavar pural aahe ka?)_                                        | Bleeding gums? Rash? (the two AI nudges) | Both nudges flash teal → **Asked ✓**                                                                                                                         |
| 5   | Patient | **नाही, असं काही नाही.** _(Nahi, asa kahi nahi.)_                                                                                     | No, nothing like that                    | No new symptoms                                                                                                                                              |
| 6   | Doctor  | **Write parchi.** (or press **W**)                                                                                                   |                                          | **DICTATING** banner                                                                                                                                         |
| 7   | Doctor  | **Diagnosis viral fever, suspected dengue. Tab Brufen 400 TDS for 3 days khane ke baad. Tab Panto 40 OD for 5 days khane se pehle.** |                                          | Two rows. Line 2 is a near-match, so ParchiFlow asks: _"Doctor, I may have misheard line 2. Did you mean Pan 40 or Pan-D 40?"_                               |
| 8   | Doctor  | **Haan, Pan 40.**                                                                                                                    |                                          | Line 2 confirmed. Then: _"Doctor, Ibuprofen may worsen bleeding in suspected dengue. Shall I replace it with Paracetamol 650?"_ (Second Opinion card pulses) |
| 9   | Doctor  | **Haan, badal do.**                                                                                                                  |                                          | _"Swapped. Paracetamol 650, three times a day."_ Line 1 becomes Dolo 650 TDS after food                                                                      |
| 10  | Doctor  | **Advise CBC and Dengue NS1 test.**                                                                                                  |                                          | Labs added; Suggested tests tick ✓                                                                                                                           |
| 11  | Doctor  | **Done parchi.** (or press **D**)                                                                                                    |                                          | _"Prescription synced. Family instructions are ready in Marathi."_ Marathi instructions, WhatsApp card, QR, **Verified ✓ n/n**                               |

Variant for line 9 (override instead of swap): **"No, because platelets are normal."** →
_"Understood. Ibuprofen stays; your reason is logged."_ and the card shows the reason.

If the recogniser writes "Pan 40" correctly at line 7, there is no "misheard" question; that's
correct behaviour, go straight to the Ibuprofen question.

## Consult B: sore throat, look-alike, override

| #   | Who     | Say                                                                                                                 | Meaning                   | You should see / hear                                                                                                                                                                                                     |
| --- | ------- | ------------------------------------------------------------------------------------------------------------------- | ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Doctor  | **ParchiFlow, naya patient.**                                                                                       |                           | New consult with the next waiting patient; the language stays **मराठी** (a language you picked by hand survives "naya patient"; the New Patient button resets it to Auto). Click **Elderly 68F** if you want Sunita again |
| 2   | Patient | **डॉक्टर, मला दोन दिवसांपासून घसा दुखतो आणि खोकला आहे.** _(Doctor, mala don divsanpasun ghasa dukhto aani khokla aahe.)_ | Sore throat 2 days, cough | Sore throat ×2 days, Cough; Pharyngitis / URTI                                                                                                                                                                            |
| 3   | Doctor  | **ताप आहे का? धाप लागते का?** _(Taap aahe ka? Dhaap lagte ka?)_                                                       | Fever? Breathless?        | Fever and breathlessness nudges → **Asked ✓**                                                                                                                                                                             |
| 4   | Patient | **थोडा ताप आहे.** _(Thoda taap aahe.)_                                                                               | A little fever            | Fever chip                                                                                                                                                                                                                |
| 5   | Doctor  | **Write parchi.** (or **W**)                                                                                        |                           | DICTATING                                                                                                                                                                                                                 |
| 6   | Doctor  | **Diagnosis pharyngitis. Tab Azithro 500 OD for 3 days khane ke baad. Tab Levocet 5 HS for 5 days.**                |                           | _"Doctor, did you mean Azithromycin 500mg or Erythromycin?"_ The Second Opinion card shows the antibiotic-for-sore-throat warning (major: shown, not spoken)                                                              |
| 7   | Doctor  | **Azithromycin.**                                                                                                   |                           | Look-alike resolved                                                                                                                                                                                                       |
| 8   | Doctor  | **Line 2 hatao.**                                                                                                   |                           | Levocet row deleted                                                                                                                                                                                                       |
| 9   | Doctor  | **Override because tonsils have pus.**                                                                              |                           | _"Understood. Azithromycin stays; your reason is logged."_ Card shows overridden with the reason                                                                                                                          |
| 10  | Doctor  | **Done parchi.** (or **D**)                                                                                         |                           | Synced, Marathi instructions                                                                                                                                                                                              |

## After both consults

- Scan the QR with your phone → `/explain` in Marathi → **Listen**.
- Open **/verify**: both consults are listed; **Tamper demo** shows the tampered state.
- KPI strip counts 2 live consults (not demos).

## If a line misbehaves

| What happens                                                                                | Why / what to do                                                                                                                                   |
| ------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| Transcript shows English words ("Diagnoses", "Wireless") and your Marathi lines are missing | The language is on **Auto** (English recogniser). Pick **मराठी** and say the line again.                                                           |
| A line starts with "Listening doctor…" or another ParchiFlow phrase                         | Its voice leaked into the mic. Wait for it to finish, use earphones, or lower the volume.                                                          |
| A doctor question gets a **Patient** badge                                                  | The recogniser dropped the final **का**. Say it again, ending clearly on "…का".                                                                    |
| A symptom chip is missing                                                                   | Look at the transcript text: if the recogniser changed a word, repeat the line slowly.                                                             |
| "Write parchi" / "Done parchi" not caught                                                   | Press **W** / **D**.                                                                                                                               |
| No question after line A7                                                                   | Check the rows: if Brufen was heard as something else, say **"Line 1 hatao"** and dictate **"Tab Brufen 400 TDS for 3 days khane ke baad"** again. |
| The answer isn't taken                                                                      | You answered while ParchiFlow was still talking. Wait for it to finish and say it again, or tap **Accept** / the option on the card.               |
