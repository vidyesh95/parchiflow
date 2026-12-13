# ParchiFlow — Finale stage script (Sun 13 Dec, Scaler Electronic City)

Audience: investor/founder jury. Core run is **3 minutes**, with a **+2 min** extension if the slot allows and a **60 s** emergency cut.
Rule of thumb: let the app talk. When ParchiFlow speaks, stop talking until it finishes.

---

## 0. Today (official rules sheet)

| Time      | What                                                                                                                                                                    |
| --------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 10:30     | Mentor visit 1. They tell you your Round 1 slot.                                                                                                                        |
| 12:30     | Mentor visit 2. Run the **Round 1 script (§1a)** on them and show the deck.                                                                                             |
| 1:30–2:30 | Google Form: GitHub link, PowerPoint (`docs/ParchiFlow-Deck.pptx`), live link `https://parchiflow.vercel.app`. **Submit by 1:45**; don't wait for 2:25.                 |
| 2:30–4:30 | **Round 1:** 4-minute slot with a _different_ mentor. 2–3 min live demo, then Q&A. Likely asks: what you built yourselves, what if voice or AI fails, who your user is. |
| 5:00      | Top 15 announced.                                                                                                                                                       |
| 5:00–6:30 | **Round 2:** 6 minutes on stage **including Q&A**, deck plus a working live demo (**§1b**). A recorded video does not count as the demo. 7 jurors, 4 criteria × 25%.    |

---

## 1a. Round 1 (mentor, 4-min slot): 2:30 live, then Q&A

Rule: "complete your core task live, then show your strongest feature". Use the live mic, not the simulator. The clean clinic app is `/`; the full demo screen (simulator, KPIs, Gemini badge, keystroke counter) is `/demo` (☰ menu → **Demo & simulator**). Mic sensitivity **Stage** (☰ menu); headset if you have one.

| Time      | Say                                                                                                                                                                     | Do (live mic)                                                                                                                                                                                                                                                                                   |
| --------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0:00–0:15 | "My user is a solo family doctor seeing 60 to 100 patients a day, about two minutes each. The task: speak the consult, get a safety-checked parchi, zero typing. Live." | Clinic app (`/`), Ready. Nothing to click but the mic.                                                                                                                                                                                                                                          |
| 0:15–1:10 | _(core task, let the app talk)_                                                                                                                                         | **Start listening** → "Write parchi" → "Tab Azithro 500 OD for 3 days khane ke baad" → wait for _"did you mean Azithromycin 500mg or Erythromycin?"_ → "Azithromycin" → "Paracetamol 650 three times a day for 3 days" → "Done parchi" (→ "Confirm" if asked). Show the parchi / WhatsApp card. |
| 1:10–2:05 | "Now the strongest part: it checks before it prints, and asks."                                                                                                         | "Next patient" → pick **Toddler 1½ y** → "Chlorpheniramine phenylephrine drops three times a day for 3 days" → safety hold, spoken (no cough/cold medicine under 2, DGHS Oct 2025). Answer it by voice.                                                                                         |
| 2:05–2:30 | "The rules, parser and record run on this laptop. Gemini only helps with messy speech; if it or the mic fails, I type in the Wispr Flow bar and the check still runs."  | Typing fallback: ☰ → **Type instead** opens the text bar. The on-device / Gemini badges live on `/demo`. "Want to try it yourself?"                                                                                                                                                            |

Fallback: if the mic fails twice, say "same flow with our simulator" → ☰ → **Demo & simulator** (`/demo`, keep it open in a second tab) → **▶ Stage demo**, and offer them the keyboard (☰ → **Type instead** on `/`).

Short answers to the three likely questions:

- **Built yourselves?** Everything except speech-to-text and voices: the voice state machine, 87-symptom lexicon, Rx parser for Hinglish and shorthand, 55-drug database, 26 cited safety rules, echo guard, tamper-evident record, FHIR bundle, 37-case regression gate. Deck slide 9.
- **Voice or AI service fails?** Safety and parsing are local and need no key. Mic fails → Wispr Flow bar or typing. TTS fails → on-screen prompt and tap. No provider error ever shows. Deck slide 15.
- **Who's the user?** Solo family doctor, private OPD, tier-1/2 city, 60–100 patients a day, writes by hand today. Honest: only I have tested it so far; the pilot is how we find out. Deck slide 3.

## 1b. Round 2 (jury, 6 min including Q&A)

Aim to stop talking at **4:30** so there's 90 s for questions.

| Time      | Slide / screen | Say                                                                                                                                                                                                                                                                                    |
| --------- | -------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0:00–0:45 | Deck 2 → 3     | The §2a opener, first two paragraphs only. Then: "Our user is a solo family doctor with a full waiting room. Honestly, only I have tested it so far; the pilot is how we find out."                                                                                                    |
| 0:45–1:15 | Deck 4 → 5     | "Bottom-up, 50K clinics is ₹60–90 Cr a year. Realistically, ~3,000 paying clinics in three years. They pay because the free tier stops at 30 consults a day and our user sees 60 to 100."                                                                                              |
| 1:15–1:30 | Deck 6 → 7     | "Today it's handwriting or an EMR. Voice fits because the doctor is already talking. Eka and HealthPlix prove doctors want voice; we add the gate that asks before it prints."                                                                                                         |
| 1:30–3:45 | App            | **▶ Stage demo** from §2 (0:20–2:15: interpreter, misheard Dolo, Ibuprofen in dengue, family QR to a judge), then one live-mic line (§4) so they see it's real.                                                                                                                        |
| 3:45–4:20 | Deck 15 → 16   | "API cost is real: ~₹0.35–0.60 a consult with cloud speech, close to our price at 80 consults a day, so parsing and safety stay on the laptop and only hard lines go to the cloud. What we don't know: whether doctors pay, and real accuracy in a loud OPD. The pilot measures both." |
| 4:20–4:30 | Deck 17        | "100 clinics in Virar and Mumbai, 7 KPIs. ParchiFlow: speak the consult, skip the typing."                                                                                                                                                                                             |
| 4:30–6:00 | —              | Q&A (§6).                                                                                                                                                                                                                                                                              |

---

## 1. Before you walk on (10 min)

**Laptop**

- [ ] Power connected, Do Not Disturb on, notifications off, only Chrome open.
- [ ] Use a fresh **Incognito** window. The "Today / avg / +N/day" counters and the `/verify` list then start empty. Allow the mic once.
- [ ] Run locally: `pnpm build && pnpm start`, then open `http://localhost:3000`. Simulators, voices and safety all work offline from static files. Keep `https://parchiflow.vercel.app` open in a second tab as a backup.
- [ ] Zoom the browser to 110–125% so the back row can read the parchi. The ParchiFlow caption is already large.
- [ ] Route audio out through HDMI/venue PA. Play the Stage demo for 5 s to set the volume, then click **Stop** and **New Patient**.

**Settings on the cockpit** (re-check after every reload; _Read aloud_ resets to OFF)

- [ ] **Read aloud (TTS)**: ON
- [ ] **Mute voice prompts**: OFF
- [ ] Speed **1x**
- [ ] Noise gate: **Stage** (−45 dB) if you will use the live mic, otherwise leave it on **Clinic**.
- [ ] No `?debug=1` in the URL.
- [ ] Start the mic once: the top bar should show **Speech: ✦ Gemini** (Auto language). If it says **Speech: Chrome**, Gemini speech is off or failed; everything still works, but speak Hinglish (Chrome can't write Marathi in Auto).

**Other tabs to have open:** `/verify`, `/evals`, `/deck` (in case they ask for numbers).
**Phone:** camera ready to scan the family QR. Hand it to a judge.
**Backup:** deck as PowerPoint and PDF (`docs/ParchiFlow-Deck.pptx`, `docs/ParchiFlow-Deck.pdf`). The demo video is a last resort only: the rules say a recorded video does not count as the demo.

---

## 2. The 3-minute run

| Time      | Say (verbatim-ish)                                                                                                                                                                                                                                                                                   | Do                                                                                                | They see / hear                                                                                                                                                                                                                                              |
| --------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 0:00–0:20 | "An Indian OPD doctor has about two minutes per patient, and a busy clinic sees 60 to 100 a day. Today that's a handwritten parchi nobody can read, and no time for a safety check. ParchiFlow lets the doctor **speak the consult** and get a safe, printed prescription with **zero keystrokes**." | Point at **Keystrokes: 0** in the top bar.                                                        | Cockpit, Ready.                                                                                                                                                                                                                                              |
| 0:20–0:30 | "Ramesh has had fever for four days. He speaks Hindi; the doctor speaks English. Watch ParchiFlow listen."                                                                                                                                                                                           | Click **▶ Stage demo**.                                                                           | Doctor (male) and patient voices; pill "Listening to consultation"; symptom chips appear; each Hinglish line shows its **English** under it (EN).                                                                                                            |
| 0:30–0:47 | "The doctor asks in English, and ParchiFlow's **interpreter** asks Ramesh in Hindi. It pulls symptoms out of his answers: high fever, body ache, pain behind the eyes. Dengue goes on the board, and the **AI nudges** tell the doctor what to ask next. Watch him take one: bleeding signs."        | Point at the 🔊 line under the doctor's question, then the **AI nudges** card.                    | Doctor: _"Any bleeding from the gums, or black stools?"_ → interpreter (female voice) _"मसूड़ों से खून आता है?…"_, the 🔊 line pulses → Patient: _"Nahi sir, aisa kuch nahi."_ (EN: No sir, nothing like that.) → the nudge flashes teal and moves to **Asked ✓**. |
| 0:47–0:58 | "Now he dictates. Watch two things: he prescribes **Ibuprofen**, and the speech engine mishears Dolo as **Dola**."                                                                                                                                                                                   | —                                                                                                 | **DICTATING** banner; Rx rows fill in; line 2 reads Dola 650.                                                                                                                                                                                                |
| 0:58–1:08 | _(stop talking)_                                                                                                                                                                                                                                                                                     | —                                                                                                 | ParchiFlow: _"Doctor, I may have misheard line 2. Did you mean Dolo 650?"_ → Doctor: _"Haan, Dolo 650."_ → line 2 confirmed.                                                                                                                                 |
| 1:08–1:23 | _(stop talking)_                                                                                                                                                                                                                                                                                     | —                                                                                                 | ParchiFlow: _"Doctor, Ibuprofen may worsen bleeding in suspected dengue. Paracetamol already covers the fever. Shall I drop Ibuprofen?"_ The Second Opinion card pulses. Doctor: _"Haan, hata do."_ → _"Dropped. Paracetamol stays for fever."_              |
| 1:23–1:40 | "First it makes sure it **heard right**, then it checks it's **safe**, and it names the safer option. The doctor always decides; if he says no, his reason is logged."                                                                                                                               | Point at **Suggested tests** in the Dengue card.                                                  | Doctor: _"Advise CBC and Dengue NS1 test."_ → CBC ✓ · Dengue NS1 Antigen ✓; **Done parchi** → "Parchi synced", Verified ✓ 14/14.                                                                                                                             |
| 1:40–2:15 | "One consult produces everything: the printed parchi, a WhatsApp copy, and **instructions for the family in their language**." Hand the phone to a judge: "Scan that."                                                                                                                               | Point at the WhatsApp card and QR in the commit drawer. Optionally **Print parchi** (A5 preview). | Phone opens `/explain` in Hindi ("डेंगू की आशंका…") with **Listen** and the danger signs to watch for.                                                                                                                                                           |
| 2:15–2:30 | "Every consult is sealed in a hash-chained record. If anyone edits it, it shows."                                                                                                                                                                                                                    | Click **Open /verify** → **Tamper demo**.                                                         | "✓ intact" → "✗ Tampered at #N".                                                                                                                                                                                                                             |
| 2:30–2:45 | "Safety isn't an LLM's opinion. A deterministic engine with 26 contraindication rules is the gate, and it runs with no API key. On our golden set: 100% critical-flag recall, 2.9 milliseconds."                                                                                                     | Switch to the `/evals` tab.                                                                       | Scorecard tiles.                                                                                                                                                                                                                                             |
| 2:45–3:00 | "We're starting with a Mumbai pilot: 100 clinics, 7 KPIs. Bottom-up, 50K clinics is ₹60–90 Cr a year. ParchiFlow: speak the consult, skip the typing."                                                                                                                                               | (Optional) switch to `/deck` slide 4 or 18.                                                       | —                                                                                                                                                                                                                                                            |

> KPI strip: after simulator demos it reads **"Today: N patients (N demo) · DEMO Pace & ₹ impact: from live consults only"**, which is fine to leave on screen. After the live-mic segment it projects from that ~1-minute consult and looks inflated, so don't point at it. Use the deck's numbers.

---

## 2a. Jury opener (Round 2, about 75 s, before the deck)

> Indian OPD doctors spend about two minutes per patient, according to a BMJ Open study, and busy clinics see 60 to 100 patients a day. Doctors speak fast, in English mixed with Hindi, Marathi or Tamil, and in shorthand: "Dolo 650 TDS for 3 days."
>
> ParchiFlow is a voice-first clinical copilot and prescription engine for these clinics. The doctor just talks to the patient. ParchiFlow listens, writes the parchi, and checks it before it prints, against Indian and WHO guidance. No ibuprofen in suspected dengue (NVBDCP). No cough and cold medicine for children under two (Health Ministry advisory, October 2025). If something is wrong, it stops and asks. Gemini helps it understand mixed-language speech; the safety checks run on the device and never depend on the cloud.
>
> When a treatment goes wrong, Indian doctors face complaints, courts and too often violence: in an IMA study, more than 75% of doctors reported violence at work. A doctor's best defence is the record. ParchiFlow writes a tamper-evident one while they talk: what the patient said, what the doctor asked, what ParchiFlow warned, and what the doctor decided and why.
>
> It's free for up to 30 patients a day, then ₹999 a month, less than ₹35 a day.
>
> Some senior doctors say good medicine doesn't need AI. The judgement is theirs, and it should stay theirs. AI is a river: you can't stop it, but you can steer it. ParchiFlow never prescribes. The doctor decides; ParchiFlow makes sure nothing is missed, and that it's written down.

Sources to open once before quoting: Irving et al., BMJ Open 2017 (India ≈ 2 min per consult); IMA 2017 study (75%+, cited second-hand); DGHS advisory 3 Oct 2025 (seen via news). Don't say "first" or "only", "proves innocence", or that it works offline in villages.

---

## 3. Extension (+2 min, if the slot allows)

**A. Child + mother (60 s)**: shows multiple speakers, paediatric safety and distinct voices.

- Say: "Six-year-old Ananya, 18 kilos. Her mother does the talking, then Ananya speaks for herself."
- Click **Child + mother**. Mother and child each get their own voice and a **Mother** / **Child** badge in the transcript.
- The doctor prescribes Ciplox. ParchiFlow asks: _"Ciprofloxacin is not recommended for a 6-year-old. Shall I drop Ciprofloxacin?"_ → "Haan, hata do." → _"Dropped."_ The card says **Why:** ORS and zinc are the standard, but ParchiFlow does not write them; the doctor dictates any replacement. Say: "ParchiFlow only flags and removes. The doctor writes every medicine."
- The syrup dose is checked against her weight (mg/kg); ORS stays.

**B. Marathi clinic, noisy (50 s)**: shows Marathi, noise and look-alike drugs.

- Say: "Sunita Patil, 68, a Marathi consult in a crowded OPD. The crowd chatter gets filtered out." The patient context switches to **Elderly 68F**.
- Click **Marathi clinic · noisy**. The language pill reads **Auto · detected: मराठी**, and the noise lines are dropped.
- The doctor says "Azithro 500". ParchiFlow asks: _"Doctor, did you mean Azithromycin 500mg or Erythromycin?"_ → "Azithromycin." → resolved; Marathi instructions.

**C. Any of five more languages, or English (40–60 s each, on request)**: click **More languages (6)** under the demos.

- In every language demo the doctor asks in English and the **interpreter** (female voice) asks the patient in their language; the patient's answers show in English under each line.
- **English** (doctor and patient both in English: look-alike Azithro, misheard Dolo, override by voice), **ಕನ್ನಡ Kannada** (Bengaluru fever: nudge, misheard Dolo, Ibuprofen dropped), **தமிழ் Tamil** (mother of a 6-year-old: Cipro → Zinc), **తెలుగు Telugu** (look-alike Azithro, delete a line, override with a reason), **ગુજરાતી Gujarati** (penicillin allergy catches Augmentin), **മലയാളം Malayalam** (diabetic: look-alike Glycomet, swap to Paracetamol).
- For a Bengaluru jury, offer **Kannada** first. Say: "Doctors routinely cross state lines. A Mumbai or Delhi doctor posted in Bengaluru or rural Karnataka hits a language wall on day one. With ParchiFlow the doctor speaks English, the patient hears Hindi or Kannada, and the record stays structured." Full lines with meanings: `docs/language-demos.md`.

**E. Follow-up from the old paper (40 s)**: shows that the paper itself is the record, with no database.

- Say: "Patients in India carry their old parchi, or a photo of it on WhatsApp. ParchiFlow prints an OPD case paper like the hospitals do, and its top-right QR carries the whole visit."
- Click **Scan old parchi** → **Try sample paper** (or hold a phone photo of a printed paper up to the laptop camera). The **Follow-up** card shows the last visit: an 11 kg toddler given CPM + phenylephrine drops for a cold.
- Say "Repeat medicines" (or press the button). Today's rules re-check the old prescription and stop: _"cough and cold medicine is not advised under two years…"_. Say: "An old prescription from somewhere else is checked again, not copied blindly."

**D. Jan Aushadhi (15 s)**: tick **Show Jan Aushadhi (save ₹N)** on the prescription. "Every parchi shows the generic and the saving. That matters to a patient paying out of pocket."

---

## 4. Live mic: the "it's real" moment (30–40 s, optional)

Only do this with a headset or lav mic on venue Wi-Fi; live speech recognition needs internet. Set the noise gate to **Stage** first.

1. Click the mic (**Start listening**).
2. Say: **"ParchiFlow, naya patient."** A new consult starts with the next patient in the queue.
3. Say: **"Write parchi."** (or press **W**) → DICTATING banner.
4. Say: **"Tab Azithro 500 OD for 3 days khane ke baad."**
5. **Wait** until ParchiFlow finishes asking _"Doctor, did you mean Azithromycin 500mg or Erythromycin?"_, then say **"Azithromycin."**
6. Say: **"Done parchi."** (or press **D**). There is one button: **Done parchi** (no separate Confirm).

Other phrases that work live:

| Phrase                                | What it does                                    |
| ------------------------------------- | ----------------------------------------------- |
| "Line 2 hatao" / "delete line 2"      | removes a row                                   |
| "Haan" / "yes" / "hata do"            | after a question: accept                        |
| "No, because platelets were normal"   | after a question: override, reason logged       |
| "Rehne do" / "keep it"                | keeps a flagged line                            |
| "Haan, Dolo 650" / just the drug name | confirms a line it asked "did you mean…?" about |

Plain English works too, for mentors who don't know these phrases (the **Try saying** chips under the mic show the next step):

| Phrase                                                                                                                                         | What it does                                                                                                  |
| ---------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| "Give paracetamol 650 three times a day for 3 days"                                                                                            | starts dictation by itself and adds the row (no "write parchi" needed)                                        |
| "1-0-1", "morning and night", "when needed", "once a week"                                                                                     | BD, BD, SOS, weekly                                                                                           |
| "Remove cetirizine" / "cetirizine hatao"                                                                                                       | removes that medicine                                                                                         |
| "Change paracetamol to 5 days" / "make it twice a day"                                                                                         | edits that row (or the last one)                                                                              |
| "Done" / "finish" / "save" / "print" / "that's it"                                                                                             | syncs the parchi (only once it has a line)                                                                    |
| "Yes" / "looks good" at review                                                                                                                 | confirms                                                                                                      |
| "Next patient" / "new consultation"                                                                                                            | starts the next consult                                                                                       |
| **Scan old parchi** (camera, photo, pasted code or a USB scanner), then "Repeat medicines" / "same medicines" / "wahi dawai"                   | loads the last visit from the paper's QR and re-adds its medicines; today's safety rules check them again     |
| Pick **Toddler 1½ y**, then "Chlorpheniramine phenylephrine drops three times a day for 3 days" (or "Benadryl syrup 5 ml at night for 3 days") | safety hold: no cough/cold medicine under 2 (DGHS, Oct 2025); CPM + phenylephrine not under 4 (CDSCO / MoHFW) |

**Wispr Flow:** the command bar ("Dictate with Wispr Flow or type a command") accepts the same phrases. If the browser mic struggles, dictate into it with Wispr Flow.

**Live interpreter (optional; needs internet + Gemini key).** Doctor speaks English, patient speaks their language.

On the clinic app (`/`) there is **no language picker and no turn button**. Gemini speech hears which language each line is in.

1. **Interpreter** is on by default (switch under the mic). It shows "Listens for the patient's language".
2. Start listening. When the patient first speaks in their language, the line gets an English sub-line (EN) and the switch shows e.g. **Patient speaks: मराठी ⇄ English**.
3. From then on, ask in English, e.g. _"Do you have fever? Any headache or body pain?"_. About a second later the translation appears under your line (🔊) and the interpreter (female voice) says it. The mic ignores everything while she speaks.
4. The patient answers in their language: their line, English under it, symptoms on the board. No buttons.
5. For the parchi, say "Write parchi" and dictate in English as usual. (`/demo` still has the old hand-picked language + **T** turn button.)

- Commands ("Write parchi", "naya patient", "haan, hata do") are never interpreted. A doctor already speaking the patient's language (e.g. Hinglish to a Hindi patient) is not repeated.
- No Gemini / no internet: nothing is translated or spoken; the consult itself works as usual. The command bar (Wispr Flow) goes through the interpreter too.

---

## 5. If something breaks

| Problem                                       | Do this (don't apologise, keep talking)                                                                                          |
| --------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| No sound                                      | The captions carry it; read the caption aloud. Check the output device afterwards.                                               |
| Speech chip flips to Chrome mid-consult       | Gemini speech failed (Wi-Fi, quota). Keep going: Chrome took over and listening continues. Don't mention it unless asked.        |
| A line has the wrong speaker                  | Tap the **Doctor/Patient** chip on that line to flip it: "the doctor can always correct it with one tap".                        |
| Live mic doesn't hear you                     | "Let me show you the same flow with our simulator" → `/demo` → **▶ Stage demo**.                                                 |
| Question asked but the answer isn't picked up | Tap **Remove it** / **Keep (I've checked)** on the Second Opinion card: "the doctor can always tap".                             |
| Wi-Fi is down                                 | You're on localhost: simulators, voices and safety all work offline. Skip the live mic and the phone scan.                       |
| A stray safety hold you didn't expect         | Tap **Keep (doctor confirmed)** or **Delete line** on the flagged row and narrate: "it stops the line until the doctor decides". |
| Page frozen or garbled                        | Reload, tick **Read aloud** again, run **▶ Stage demo** (about 70 s).                                                            |
| Laptop dies                                   | Play the backup video from your phone or another laptop, then go to the deck.                                                    |

---

## 6. Q&A cheat sheet (honest answers)

- **"What if the AI is wrong?"** The safety gate is deterministic: 26 contraindication rules plus dose, look-alike, duplicate and paediatric checks. The LLM is optional and its output is re-validated by that engine. The doctor makes every call, and overrides are logged with the reason in a tamper-evident record.
- **"The doctor accepted dropping the drug. Who fills the gap?"** The doctor. ParchiFlow never adds or swaps a medicine or test on its own: on a problem it flags it, explains why (e.g. "ORS + zinc is the WHO/IAP standard" for the child on Ciplox), and on a yes it only removes the risky line. Missed tests or ORS show as reminders the doctor taps **Noted** on. Anything from the cloud helper is kept only if the doctor actually said it.
- **"What if it mishears a drug name?"** Anything it matched only by sound or spelling, it confirms out loud before checking safety ("Did you mean Dolo 650?"). Exact brand and generic names go straight through.
- **"Isn't this just transcription?"** Transcription gives you text. ParchiFlow gives you a structured prescription, a safety check that asks before acting, family instructions in their language, a generic-price option, and a sealed record. One flow, zero typing.
- **"Indian OPDs are loud."** Noise gate with Clinic/Stage presets. Look-alike and possibly misheard drugs always get a spoken confirmation. A yes/no answer only counts after the question has finished. The echo filter ignores its own voice.
- **"Which languages?"** Eight: Hindi, Marathi, Kannada, Tamil, Telugu, Gujarati, Malayalam and English (plus Hinglish), detected from what the patient says. Family instructions, WhatsApp and the QR page come out in the patient's language. Play any of them from **More languages**.
- **"Does the interpreter work live?"** Yes. It's on by default and needs no setup: it hears the patient's language by itself (no picker, no turn button). Gemini Flash translates each utterance (about a second), Gnani speaks the doctor's question in the patient's language, and the mic is locked while it speaks so it never hears itself. Without internet or a key it stays quiet and the consult carries on. The simulator demos use scripted translations so they also run offline.
- **"The doctor doesn't speak the patient's language?"** That's the interpreter: the doctor asks in English, ParchiFlow asks the patient in Hindi or Kannada, and the answer shows in English. "A Mumbai doctor posted in Bengaluru hits a language wall on day one." Click **More languages → ಕನ್ನಡ**.
- **"Patient data / privacy?"** Consult records stay on the device. Share links carry the data in the URL fragment, which never reaches our server. Today's prototype uses the browser's speech recognition; production moves to an Indic ASR partner. The ABHA sync shown is an ABDM sandbox simulation.
- **"No database? How do you see the previous visit?"** The paper is the record. The QR at the top right of the case paper carries the visit: patient, complaints, diagnosis with ICD-10 code, and medicines. Scanning the old paper, a WhatsApp photo of it, or a USB scanner restores it on any device with no server. The WhatsApp message carries the same code as text, so a patient who loses the paper forwards the message and the clinic pastes it in. "Repeat medicines" re-checks them against today's patient. Production adds clinic-owned encrypted backup and ABHA sync for patients who lose the paper.
- **"Validation?"** A 37-case golden set (command, clinical and adversarial): 100% critical-flag recall, 0 false alarms, p50 5.5 ms. Honestly, no doctor has used it yet; I've tested it end to end playing both doctor and patient. The pilot is how we find out: 100 clinics, 7 KPIs. Never present a persona or a made-up quote as a real doctor.
- **"Cost to run?"** The core engine runs locally for free. The LLM is optional per consult, and scripted voice prompts are pre-recorded static files. Be straight about the margin: with cloud speech on every consult our estimate is ~₹0.35–0.60 a consult, about ₹730–1,250 a month at 80 consults a day, close to the ₹999–1,499 price. So only hard lines go to the cloud, and the pilot measures the real figure (deck slide 15).
- **"Regulation?"** It's positioned as clinical decision support with the doctor in the loop. Efficacy claims come only after pilot data.
- **"Business?"** Deck slides 4 and 5: ₹60–90 Cr a year bottom-up from 50K clinics; realistically ~200 paying clinics in year 1 and ~3,000 by year 3 (assumptions, not traction), landing through IMA, pharma reps and compounders.
- **"How many will adopt?"** Deck slide 5: 100 pilot clinics → ~1,000 active and ~200 paying by month 12 → ~10,000 active and ~3,000 paying by year 3, assuming 20–30% convert after the free cap. The pilot tests that conversion.
- **"Which parts did you build?"** Deck slide 9: see §1a.
- **"Competition?"** Deck slides 6 and 7. Eka Care and HealthPlix already offer voice prescriptions, which proves doctors want voice. Eka's interaction check is an alert in the doctor's view; ParchiFlow stops the parchi and asks before it prints, and gives the family instructions in their own language. Incumbents could copy the gate, so we'd also offer it to EMRs as an API. Never say "first" or "only" (sources checked 12 Dec 2026).
- **"Is Gemini doing everything?"** No. Point at the top bar: **Safety: on-device rules** and **✦ Gemini · used N×**. Gemini helps understand mixed-language speech and translates for the interpreter (each translated line is tagged ✦ Gemini). The parser, safety rules, verifiers and record run on this laptop; if Gemini is slow or down, the parchi still gets checked.
- **"Offline / rural?"** The safety core already runs on the device. Speech recognition needs internet today, so we don't claim villages yet. Roadmap: a shared clinic box per PHC cluster with offline Indic speech models and an open Gemma model, cloud only for hard cases (deck slide 18).
- **"Risks?"** Deck slide 15: service outage, speech errors, a missed warning, API cost, consent and privacy, doctor habits, each with a fallback. Slide 16: what we don't know yet (do doctors want it, will they pay, real accuracy, prompt fatigue, real cost, the regulatory line).

---

## 7. Numbers you can say (all from the app or deck)

- About 2 minutes per patient (BMJ Open 2017); 60–100+ a day in busy clinics (deck slide 2)
- 55 drugs, 26 contraindication rules, 6 safety-flag types
- Eval: 37 cases, 100% critical-flag recall (13/13), 100% command accuracy, 0% false alarms, p50 5.5 ms / p95 18 ms
- Keystrokes: 0
- ₹60–90 Cr a year from 50K clinics (bottom-up estimate); realistic adoption ~200 paying clinics in year 1, ~3,000 by year 3 (assumptions); pilot: 100 clinics, 7 KPIs

**Don't say:** the KPI strip's +N/day or ₹/mo after a short live consult; "certified" or "approved"; that ABHA sync is live (it's a sandbox simulation); that speech never leaves the device.

---

## 7a. Words on the deck, in plain English

**Business words (investors use these)**

- **TAM / SAM / SOM** (slide 4): three sizes of market, from biggest to smallest.
    - TAM (total addressable market): everyone who could ever use it, here 1.3M doctors.
    - SAM (serviceable available market): the part we can actually serve, here 450K busy private clinics.
    - SOM (serviceable obtainable market): the share we can realistically win, here 50K clinics.
- **ARR** (annual recurring revenue): subscription money coming in each year. The deck now says "a year".
- **SaaS** (software as a service): software paid for monthly, like a subscription. The deck now says "subscription".
- **GTM** (go-to-market): how we reach clinics and sell to them (slide 5).
- **KPI** (key performance indicator): a number that tells us whether the pilot works (slide 17).
- **Moat**: what stops a competitor from simply copying us (trust, data, distribution).
- **Cr / L**: crore (1 crore = 10 million) / lakh (1 lakh = 100,000).

**Clinic words**

- **GP / family doctor / general physician**: a doctor who sees every kind of everyday patient (fever, cough, BP) rather than one speciality. Our user.
- **OPD** (outpatient department): walk-in consults where the patient goes home the same day.
- **EMR** (electronic medical record): clinic software where the doctor types notes and prescriptions (Eka Care, HealthPlix).
- **OD / BD / TDS**: once / twice / three times a day. **1-0-1**: morning, none at noon, night.
- **LASA** (look-alike, sound-alike): drug names easily confused, e.g. Metformin and Metronidazole.
- **Jan Aushadhi**: government stores selling cheap generic medicines.
- **IMA** (Indian Medical Association): the doctors' association. **CME** (continuing medical education): training events doctors attend, a place to demo.
- **PHC** (primary health centre): a government clinic serving a cluster of villages.

**Government and standards**

- **ABDM** (Ayushman Bharat Digital Mission): India's digital health programme. **ABHA**: the patient's ABDM health ID. **FHIR R4**: the standard file format health records travel in.
- **DPDP**: the Digital Personal Data Protection Act, 2023 (India's privacy law).
- **ICMR** (Indian Council of Medical Research) and **NVBDCP** (National Vector Borne Disease Control Programme, which publishes the dengue guidelines): sources our safety rules cite.

**Tech words**

- **STT / ASR**: speech to text. **TTS**: text to speech (ParchiFlow's voice). **LLM**: large language model (Gemini).

---

## 8. Rehearsal test (Sat, and again Sun morning)

- [ ] All 3 demos, in different orders, with Read aloud ON: each question plays fully in ParchiFlow's voice, the simulator waits, the caption shows, and the consult ends "Parchi synced".
- [ ] Stage demo: exactly two questions, misheard Dolo first, then Ibuprofen; the bleeding nudge flips to Asked ✓; both suggested tests tick.
- [ ] Child demo: exactly one question (Ciplox → zinc), the Ciplox row becomes Zinc 20 DT, and Mother/Child badges show.
- [ ] Marathi demo: the **Elderly 68F** chip is selected; exactly one question (Azithromycin).
- [ ] Live mic with speakers on: "haan, hata do" right after the question → resolved; "ok" while it's still speaking → ignored; stay silent → one reminder at about 15 s.
- [ ] Phone scans the QR → `/explain` in Hindi → **Listen** plays.
- [ ] `/verify` → **Tamper demo** shows the tampered state.
- [ ] Time the 3-minute run twice with a stopwatch.
- [ ] Unplug Wi-Fi and run the Stage demo on localhost.
