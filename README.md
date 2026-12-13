# ParchiFlow

**Zero-typing, voice-first clinical copilot and smart prescription engine for high-volume Indian OPD clinics.**

Doctors dictate the consultation in English, Hindi/Hinglish, or Marathi. ParchiFlow turns speech into a validated prescription (parchi), flags unsafe lines before they reach the patient, and commits the visit to a dual-column print, WhatsApp share, or ABDM FHIR R4 bundle.

> Prototype for a hackathon. Not for clinical use.

---

## Run it in 30 seconds

```bash
docker compose up --build
```

Open **http://localhost:3000**. No `.env` file or API key needed.

Local development without Docker:

```bash
pnpm install
pnpm dev      # http://localhost:3000
pnpm test     # vitest
```

## Demo

- Live demo: https://parchiflow.vercel.app
- Video: `VIDEO_URL_TBD`

---

## Try the 3 built-in voice simulators

Open `/demo` (or ☰ menu → **Demo & simulator** in the clinic app at `/`) and use the simulator bar. No microphone needed.

| Scenario                                          | What it shows                                                                                                                                                                                               |
| ------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Fever - Hinglish** (Ramesh Kumar)               | Symptom timeline, dengue nudges, Dolo / Pan-D dictation, Jan Aushadhi generic savings, "Done parchi" syncs (10 s of silence asks for review first)                                                          |
| **Gastric - Marathi** (Sunita Patil)              | Marathi symptom idioms, red-flag nudges, H. pylori lab suggestion, Marathi Devanagari instructions                                                                                                          |
| **Noisy clinic - LASA + overdose** (Anita Sharma) | Noise gate drops ceiling-fan and crowd chatter, azithromycin look-alike (LASA) prompt, paracetamol 2000 TDS overdose hold, voice fixes such as "Azithromycin 500", "Line 2 hatao", "Done parchi", "Confirm" |

Paediatric safety: the dose check uses the patient's age and weight. A child patient with no paediatric ceiling on file gets a hold, never the adult limit.

No mic? Type commands in the command bar (Wispr Flow dictation also works there).

---

## Voice commands cheat-sheet

Phrases are matched after normalisation, so Hinglish and Devanagari variants both work.

| Action                   | Say (examples)                                                                                                                                                                     |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| New patient              | "naya patient", "new patient", "next patient", "नया पेशेंट", "नवीन रुग्ण"                                                                                                               |
| Start dictation          | "write parchi", "prescription likho", "parchi likho", "पर्ची लिखो", "चिठ्ठी लिहा"                                                                                                    |
| Add a line               | "add ...", "aur likho", "और लिखो"                                                                                                                                                  |
| Change                   | "change", "badlo", "बदलो"                                                                                                                                                          |
| Delete a line            | "line 2 hatao", "hatao line 2", "लाइन 2 हटाओ"                                                                                                                                      |
| Resolve a flag           | Name the drug, e.g. "Azithromycin 500"; "keep" / "as is" / "rehne do" keeps the original                                                                                           |
| Done (sync)              | "done parchi", "parchi ho gaya", "बस", "पर्ची डन". The doctor's sign-off: the parchi syncs immediately (blocked only by an open safety flag).                                       |
| Silence (ask for review) | After 10 s of silence the parchi goes to **Review** and ParchiFlow says "Parchi ready for review. Say confirm to sync, or keep dictating to edit." Nothing syncs on silence alone. |
| Confirm (sync)           | "confirm", "haan confirm", "कन्फर्म", or "done parchi"; or tap **Confirm & Sync**                                                                                                    |
| Edit during Review       | "line 2 hatao" (delete), "add Tab Pan 40 OD for 5 days" (add), or just dictate another line (the 10 s ring restarts, then Review again); or tap × on a row                         |

---

## How it works

```mermaid
flowchart LR
    subgraph Input
        MIC["Mic<br/>Web Audio analyser + Web Speech"]
        SIM["Simulator"]
        TXT["Text / command bar"]
    end

    MIC --> GATE["Noise gate +<br/>TTS echo guard"]
    SIM --> RED
    TXT --> RED
    GATE --> RED

    RED["Workflow reducer<br/>IDLE → LISTENING → DICTATING →<br/>COUNTDOWN → REVIEW | SAFETY_HOLD → COMMITTED"]

    RED --> ENG["Deterministic clinical engine<br/>lexicon · Rx parser · safety validator · protocols"]
    RED -. optional .-> LLM["Gemini /api/analyze<br/>(output re-validated)"]
    LLM -. re-validated .-> ENG

    ENG --> OUT["Outputs"]
    OUT --> P1["Dual-column parchi"]
    OUT --> P2["A5 print"]
    OUT --> P3["WhatsApp share (wa.me)"]
    OUT --> P4["ABDM FHIR R4 bundle"]
```

---

## Automatic language detection

No language toggle needed. Every utterance (mic, Wispr Flow text bar, or simulator) is classified locally as English, Hindi/Hinglish, or Marathi from its script and marker words (`lib/clinical/lang-detect.ts`, no API key).

- The **first non-English utterance locks the patient's language** for the visit. The doctor can switch to English afterwards; the patient's language does not change.
- The **clinical record stays English**: prescription, diagnosis, symptom timeline and the ABDM FHIR bundle (a test asserts the bundle contains no Devanagari).
- **WhatsApp goes out bilingual**: patient's language side by side with English. English-only consults get English only.
- The mic listens in Indian English (en-IN) in Auto mode, so the doctor's English, drug names and commands stay readable; Hinglish and Marathi arrive romanised and are still detected. Picking हिंदी / मराठी manually listens in that language for the conversation, and always switches to English while the doctor dictates the parchi.
- A manual override (Auto / Hinglish / हिंदी / मराठी) sits next to the mic as a fallback.

---

## Safety design

- **The deterministic validator is the only authority.** Gemini output, when enabled, is re-validated and cannot override it.
- **LLM rows are capped below the LASA confidence floor**, so an AI suggestion can never silently pass a look-alike check.
- **Commit is impossible while any flag is open.** The button, the voice command, and the review step all respect the same gate. Nothing syncs without the doctor's explicit "Done parchi" / Confirm.
- **Paediatric ceilings never fall back to adult limits.** Missing paediatric data raises a flag.

Flag kinds (`SafetyFlagKind`):

| Kind              | Meaning                                                                          |
| ----------------- | -------------------------------------------------------------------------------- |
| `lasa`            | Look-alike / sound-alike drug name with low confidence or an inexact spoken name |
| `overdose`        | Per-day dose exceeds the limit (adult or paediatric)                             |
| `peds_unverified` | Child patient, no paediatric limit on file; confirm weight-based dose            |
| `low_confidence`  | Parsed row confidence below the floor                                            |
| `unknown_drug`    | Spoken drug not found in the catalogue                                           |
| `duplicate`       | Same drug appears on more than one line                                          |

---

## Environment variables

Everything runs with no variables set. Copy `.env.example` to `.env` only to override defaults.

| Variable               | Default                     | Description                                                                     |
| ---------------------- | --------------------------- | ------------------------------------------------------------------------------- |
| `GEMINI_API_KEY`       | unset                       | Optional. Enables Gemini enhancement of the local engine                        |
| `GEMINI_MODEL`         | `gemini-3.5-flash-lite`     | Gemini model id                                                                 |
| `GEMINI_TTS_MODEL`     | `gemini-3.8-flash-lite-tts` | Gemini TTS model for spoken prompts (only with a key; browser voices otherwise) |
| `GEMINI_TTS_VOICE`     | `Kore`                      | Gemini prebuilt voice name                                                      |
| `PORT`                 | `3000`                      | Server port                                                                     |
| `NEXT_PUBLIC_APP_NAME` | `ParchiFlow`                | Display name                                                                    |

Without a key, the top bar shows a **Local Clinical Engine** badge and all features still work. `GET /api/health` reports `"engine": "local"`.

---

## Tech stack

Next.js 16 (App Router) · React 19 · TypeScript · Tailwind CSS 4 · Zod · Vitest · Docker Compose · pnpm

## Project layout

```
app/                 Next.js routes and API (/api/health, /api/analyze)
components/parchi/   Cockpit, mic and command bar, parchi table, print, WhatsApp, FHIR modal
lib/clinical/        Lexicon, Rx parser, drug matcher, safety validator, nudges, FHIR, WhatsApp
lib/workflow/        Workflow state machine (reducer) and safety summary
lib/audio/           Analyser, noise gate, speech recognition, TTS, chime
lib/llm/             Gemini client, prompt, rate limiting
data/                drugs.json (53 OPD drugs), lexicon, protocols, regional text, scenarios
hooks/               Voice workflow, mic pipeline, simulator, speech support
```

---

## Limitations

- Live microphone input needs **Chrome or Edge** (Web Speech API).
- Speaker diarisation is heuristic.
- Chrome listens in one language at a time, so language detection works on the transcribed text, and the recogniser switches language by consult stage rather than per word.
- Drug prices are approximate, covering about 53 OPD drugs.
- ABDM sync and WhatsApp are simulated. The FHIR bundle is generated locally, and WhatsApp uses a `wa.me` share link.
- Tamil instructions are text-only.
- This is a prototype. **Not for clinical use.**
