# Live mic test: Marathi patient, English doctor (live interpreter)

One person plays both roles. The doctor only speaks English; ParchiFlow's interpreter (female
voice) says each question in Marathi, and every Marathi answer shows in English under it. Every
line below has been played through the engine the way the mic feeds it with the Interpreter on
(`lib/workflow/__tests__/live-interpreter-marathi.test.ts`), so if a line misbehaves live, the cause
is what the speech recogniser heard, not the script.

Needs internet and a Gemini key (translation) — without them the consult still works, it just
isn't interpreted.

## Setup (once)
1. Chrome, `http://localhost:3000`. Headset or lav mic if you have one.
2. Mute voice prompts **OFF**. Noise gate **Clinic** (or **Stage** in a noisy room).
3. Click **New Patient**, then the **Elderly 68F** chip (Sunita Patil, 68).
4. Language dropdown: **Auto → मराठी**. (New Patient resets it to Auto, so pick it after.)
5. **Interpreter** is on by default (switch next to the language picker); once मराठी is picked you
   get two buttons: **Doctor · English** (selected) and **Patient · मराठी**. **T** switches between them.
   (Until a language is picked it says "Pick the patient's language to start"; in Auto it stays idle.)
6. Click the mic (**Tap to start**), allow it, and wait until *"Listening, doctor."* finishes.

## How the turns work
- The mic listens in the language of the selected button: Doctor = English, Patient = Marathi.
- After you ask a question, wait: ~1 s later the Marathi appears under your line (🔊 मराठी) and
  the interpreter says it. **Don't talk while she speaks** (the mic ignores it anyway). When she
  finishes, the turn flips to **Patient** by itself.
- After the patient answers, press **T** to take the turn back (it doesn't flip back on its own,
  so a two-sentence answer isn't cut off).
- Once you say "Write parchi", the turn buttons disappear: dictation and answers to ParchiFlow are
  English as usual, nothing is interpreted.

## Consult A: fever, dengue (about 2 min)

| # | Turn | Say | You should see / hear |
|---|---|---|---|
| 1 | Doctor | **Tell me, what problem do you have, and since when?** | 🔊 मराठी line, interpreter says roughly *"सांगा, तुम्हाला काय त्रास आहे आणि कधीपासून?"* → turn flips to **Patient** |
| 2 | Patient | **डॉक्टर, मला चार दिवसांपासून खूप ताप आहे आणि सगळं अंग दुखतं.** *(Doctor, mala chaar divsanpasun khup taap aahe aani sagla anga dukhta.)* | **Patient** badge; EN under it (*"Doctor, I've had a high fever for four days and my whole body aches"*); chips Fever ×4 days, Body ache; Dengue / Viral fever on the board |
| 3 | **T** → Doctor | **Any headache? Any pain behind the eyes?** | Interpreter: roughly *"डोकेदुखी आहे का? डोळ्यांच्या मागे काही दुखत आहे का?"*; behind-the-eyes nudge → **Asked ✓**; flips to Patient |
| 4 | Patient | **हो, डोकं दुखतं आणि डोळ्यामागे पण दुखतं.** *(Ho, dokka dukhta aani dolyamage pan dukhta.)* | EN: *"Yes, headache, and pain behind the eyes too"*; Headache + Retro-orbital chips; **Dengue: High**; Suggested tests CBC · Dengue NS1 |
| 5 | **T** → Doctor | **Any bleeding from the gums? Any rash on the body?** | Interpreter: roughly *"हिरड्यांमधून काही रक्तास्त्राव होतो का? शरीरावर काही पुरळ उठले आहे का?"*; bleeding + rash nudges → **Asked ✓** (no bleeding/rash symptom added) |
| 6 | Patient | **नाही, असं काही नाही.** *(Nahi, asa kahi nahi.)* | EN: *"No, nothing like that"*; no new symptoms |
| 7 | **T** → Doctor | **Write parchi.** (or press **W**) | **DICTATING**; not interpreted; turn buttons hide |
| 8 | Doctor | **Diagnosis viral fever, suspected dengue. Tab Brufen 400 TDS for 3 days after food. Tab Panto 40 OD for 5 days before food.** | Two rows → *"Doctor, I may have misheard line 2. Did you mean Pan 40 or Pan-D 40?"* |
| 9 | Doctor | **Yes, Pan 40.** | → *"Doctor, Ibuprofen may worsen bleeding in suspected dengue. Shall I replace it with Paracetamol 650?"* |
| 10 | Doctor | **Yes, change it.** | *"Swapped. Paracetamol 650, three times a day."* Line 1 → Dolo 650 TDS |
| 11 | Doctor | **Advise CBC and Dengue NS1 test.** | Labs added; Suggested tests ✓ |
| 12 | Doctor | **Done parchi.** (or **D**) | *"Prescription synced. Family instructions are ready in Marathi."* Marathi instructions, WhatsApp, QR, **Verified ✓ n/n** |

If the recogniser writes "Pan 40" correctly at line 8, there's no "misheard" question: go straight
to the Ibuprofen question. Override variant for line 10: **"No, because platelets are normal."**

## Consult B: sore throat, look-alike, override (about 1 min)

| # | Turn | Say | You should see / hear |
|---|---|---|---|
| 1 | Doctor | **ParchiFlow, new patient.** | New consult; language stays **मराठी**, Interpreter stays on, turn = Doctor. Not interpreted |
| 2 | Doctor | **What brings you here today?** | Interpreter: roughly *"आज तुम्हाला काय त्रास होतोय?"* → Patient |
| 3 | Patient | **डॉक्टर, मला दोन दिवसांपासून घसा दुखतो आणि खोकला आहे.** *(Doctor, mala don divsanpasun ghasa dukhto aani khokla aahe.)* | EN under it; Sore throat ×2 days, Cough; Pharyngitis / URTI |
| 4 | **T** → Doctor | **Any fever? Any breathlessness?** | Interpreter: roughly *"ताप आहे का? श्वास घ्यायला त्रास होतोय का?"*; fever + breathlessness nudges **Asked ✓** |
| 5 | Patient | **थोडा ताप आहे.** *(Thoda taap aahe.)* | EN: *"A little fever"*; Fever chip |
| 6 | **T** → Doctor | **Write parchi.** (or **W**) | DICTATING |
| 7 | Doctor | **Diagnosis pharyngitis. Tab Azithro 500 OD for 3 days after food. Tab Levocet 5 HS for 5 days.** | *"Doctor, did you mean Azithromycin 500mg or Erythromycin?"*; antibiotic-for-sore-throat card (shown, not spoken) |
| 8 | Doctor | **Azithromycin.** | Look-alike resolved |
| 9 | Doctor | **Delete line 2.** | Levocet row removed |
| 10 | Doctor | **Override because tonsils have pus.** | *"Understood. Azithromycin stays; your reason is logged."* |
| 11 | Doctor | **Done parchi.** (or **D**) | Synced, Marathi instructions |

The interpreter's exact Marathi comes from Gemini live, so wording can differ slightly from the
"roughly" lines above.

## If a line misbehaves

| What happens | Why / what to do |
|---|---|
| Your Marathi line shows up as English words | The turn was **Doctor** (English recogniser). Press **T** → Patient, say it again. |
| Your English question shows up in Devanagari | The turn was **Patient**. Press **T** → Doctor, say it again. |
| No Marathi under the doctor's line after ~3 s, no voice | No internet / Gemini. The consult still works: press **T** yourself and carry on. |
| Something you said while the interpreter spoke is missing | The mic is locked while she speaks; it's under **Noise filtered**. Say it again after. |
| "Write parchi" / "Done parchi" not caught | Press **W** / **D** (works on either turn). |
| A line starts with "Listening doctor…" | ParchiFlow's voice leaked into the mic at the start. Wait for it to finish, use earphones. |
| Doctor's question got a **Patient** badge | Interpreter is off or the language is on Auto: check the switch and that the pill says **Manual · मराठी**. |
