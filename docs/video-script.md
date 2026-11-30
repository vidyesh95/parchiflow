# ParchiFlow — 2:40 demo video script

Target length **2:35–2:45** (hard cap 3:00). Record 1440×900 Chrome, zoom 100%, mic close to mouth, quiet room.
Before recording: `docker compose up` (or live URL), hard-refresh, **Mute voice prompts OFF**, **Auto-print OFF** (open print manually), speed 1×, close other tabs.

| Time | Screen | Voiceover / action |
| --- | --- | --- |
| **0:00–0:20** Hook | Title card → dashboard idle (waveform "Mic standby") | "An Indian OPD doctor sees 80 patients a day — under three minutes each. Typing into an EMR breaks eye contact; handwritten parchis cause dispensing errors. ParchiFlow lets the doctor just *talk*." |
| **0:20–1:10** Live mic — Stage 1 & 2 | Click mic (Hinglish). Point to waveform + noise-gate line. | Say (as patient): *"Doctor sahib, teen din se tez bukhar hai aur badan toot raha hai."* → symptom chips appear. Say (as doctor): *"Koi ulti? BP check kiya?"* → dengue nudges + differentials. "It listens silently and surfaces what I haven't asked yet." Say *"Write parchi"* (chime). Dictate **one item per sentence, short pause between**: *"Diagnosis viral fever."* · *"Tab Dolo 650 TDS for 5 days after food."* · *"Cap Pan-D 40 OD before breakfast."* · *"Advise CBC and Dengue NS1."* → dual-column table, Jan Aushadhi savings, Devanagari instructions. Point at **Keystrokes: 0**. |
| *(optional 0:15 insert)* Auto language | Wispr text bar: type *"Doctor mala don divas pasun tap aahe"* then *"Any vomiting or rash?"* | Point at pill **Auto · detected: मराठी** and patient card "(auto-detected)": "The patient spoke Marathi, I asked in English — ParchiFlow keeps the record in English and sends WhatsApp in Marathi and English side by side." |
| **1:10–1:55** Safety moment | Run simulator 3 "Noisy Clinic + Drug Ambiguity" (or dictate live) | "Clinics are noisy." Point to *Noise filtered (3)*. "Now a sound-alike drug and an overdose." Ring **freezes**, rows go amber, ParchiFlow speaks *"Confirm medicine: Azithromycin 500 mg or Erythromycin?"*. The simulator resolves by voice (*"Azithromycin 500"*, *"Line 2 hatao"*) and ends on *"Done parchi"*. Then **New Patient** → click **Child 6F · 18 kg** (vitals strip shows Wt 18 kg) → text bar: *"Write parchi"*, *"Tab Dolo 650 TDS for 3 days"*: "Same Dolo for an 18-kilo child: 1950 mg exceeds the 1080 mg/day weight-based limit, so it holds." "Nothing is printed or synced while any flag is open." |
| **1:55–2:25** Outputs | Say *"Done parchi"* → syncs immediately, TTS "Parchi ready. Printing now." (If you pause 10 s first, ParchiFlow asks "Parchi ready for review. Say confirm to sync, or keep dictating to edit." Edit with *"Line 2 hatao"*, *"Add Tab …"*, another line, or ×; then *"Confirm"*.) | Show Safety Verified stamp, savings badge, WhatsApp bilingual card, **View ABDM FHIR bundle** (scroll MedicationRequest), Cmd+P print preview (A5 parchi with QR). |
| **2:25–2:40** Close | Terminal: `docker compose up --build` → browser localhost:3000, hover 3 simulator cards | "One command, no API keys — deterministic clinical engine, optional Gemini. Three built-in simulators so anyone can test it. ParchiFlow: speak the consult, skip the typing." |

## Recording tips
- Do a dry run of the live-mic segment twice; if Web Speech mishears, cut to the Wispr Flow text bar (same pipeline) rather than re-taking.
- Keep the language on **Auto** for the live mic (it listens in English; Hinglish works). Show the Marathi patient via the text bar insert or the Marathi simulator, since Chrome's English recogniser drops spoken Marathi.
- If "Write parchi" is not heard, starting with "Diagnosis ..." or "Tab ..." enters dictation by itself, or tap the **Write parchi** chip.
- Gemini voice may be rate-limited; the browser voice takes over automatically. Not a problem on camera.
- Keep cursor movements slow; zoom (Cmd+Plus) only on the table if needed.
- Export 1080p; upload **Unlisted**; verify duration < 3:00 and playback in an incognito window.
