# Language demos: Kannada, Tamil, Telugu, Gujarati, Malayalam

Five extra simulator demos, one per language, each about 40–60 s. The patient (or mother) speaks
their own language in its own script; the doctor asks one question in it and dictates in English,
the way most Indian OPDs work. Every demo ends with the parchi synced, the family instructions in
the patient's language, and the verifier at **Verified ✓ n/n**. All of them play with **zero API
calls** (every voice line is pre-recorded), so they work offline on stage.

Each is replayed line by line through the real engine in
`lib/workflow/__tests__/language-demos.test.ts`.

## How to play one

1. Cockpit, simulator bar → **More languages (5)** → pick a card. *Read aloud (TTS)* on.
2. Speed **1x** for a judge, **2x** if they just want to see it run.
3. When it ends: point at the **regional instructions** card (in the patient's script), the
   **WhatsApp** card, scan the **QR** → `/explain` page in that language → **Listen**.

The language pill flips by itself from the first patient line (script detection); no setting needed.

## What each one shows

| Demo | Patient | Shows |
|---|---|---|
| **ಕನ್ನಡ Kannada · fever** | Manjunath Gowda, 42 M, Bengaluru | Crowd noise filtered · Kannada symptoms with duration · dengue on top · doctor asks in Kannada, uses the **bleeding nudge** (Asked ✓) · **misheard drug** "Dola" → "Did you mean Dolo 650?" · **Second Opinion**: Ibuprofen in dengue, "Paracetamol already covers the fever" → dropped · suggested tests ordered ✓ |
| **தமிழ் Tamil · child** | Kavin Murugan, 6 M, 19 kg; mother speaks | Parent voice · Tamil symptoms · **age rule**: Ciprofloxacin for a 6-year-old → **swap to Zinc** by voice ("Yes, change it.") |
| **తెలుగు Telugu · sore throat** | Lakshmi Reddy, 35 F | **Look-alike drug**: "Azithro" → "Azithromycin or Erythromycin?" · antibiotic-for-sore-throat card (major: shown, not spoken) · **delete a line by voice** · **override by voice with a reason** ("tonsils have pus") → logged |
| **ગુજરાતી Gujarati · allergy** | Hasmukh Patel, 58 M, **penicillin allergy** on file | **Misheard** "Panto" → "Pan 40 or Pan-D 40?" · **recorded allergy** catches Augmentin → dropped with a hint · doctor **adds** Azithral by voice |
| **മലയാളം Malayalam · diabetic** | Annamma Joseph, 64 F, on metformin | Crowd noise · Malayalam symptoms · **look-alike** "Glycomate" → "Metformin or Metronidazole?" · Ibuprofen in suspected dengue → **swap to Paracetamol 650** · tests ordered |

## The lines, with meaning

### ಕನ್ನಡ Kannada · fever
| Who | Says | Meaning |
|---|---|---|
| Doctor | ParchiFlow, new patient | |
| Patient | ಡಾಕ್ಟರ್, ನಾಲ್ಕು ದಿನದಿಂದ ತುಂಬಾ ಜ್ವರ, ಮೈ ಕೈ ನೋವು. | Doctor, high fever for four days, body ache. |
| Doctor | ತಲೆನೋವು ಇದೆಯಾ? ಕಣ್ಣಿನ ಹಿಂದೆ ನೋವು ಇದೆಯಾ? | Headache? Pain behind the eyes? |
| Patient | ಹೌದು ಡಾಕ್ಟರ್, ತಲೆನೋವು ಇದೆ, ಕಣ್ಣಿನ ಹಿಂದೆ ನೋವು ಇದೆ. | Yes, headache, and pain behind the eyes. |
| Doctor (nudge) | ಒಸಡಿನಿಂದ ರಕ್ತ ಬರುತ್ತಾ? ಕಪ್ಪು ಮಲ ಆಗುತ್ತಾ? | Bleeding from the gums? Black stools? |
| Patient | ಇಲ್ಲ ಡಾಕ್ಟರ್, ಅಂಥದ್ದೇನೂ ಇಲ್ಲ. | No doctor, nothing like that. |
| Doctor | Write parchi. → Diagnosis viral fever. Tab Ibuprofen 400 BD for 3 days after food. Tab Dola 650 TDS for 5 days after food. | |
| ParchiFlow | Doctor, I may have misheard line 2. Did you mean Dolo 650? | |
| Doctor | Yes, Dolo 650. | |
| ParchiFlow | Doctor, Ibuprofen may worsen bleeding in suspected dengue. Paracetamol already covers the fever. Shall I drop Ibuprofen? | |
| Doctor | Yes, drop it. | |
| ParchiFlow | Dropped. Paracetamol stays for fever. | |
| Doctor | Advise CBC and Dengue NS1 test. → Done parchi | |
| ParchiFlow | Prescription synced. Family instructions are ready in Kannada. | |

### தமிழ் Tamil · child
| Who | Says | Meaning |
|---|---|---|
| Doctor | ParchiFlow, new patient | |
| Mother | டாக்டர், இவனுக்கு ரெண்டு நாளா காய்ச்சல், வயிற்றுப்போக்கு இருக்கு. | Doctor, he has had fever for two days, and loose motions. |
| Doctor | வாந்தி இருக்கா? ஒரு நாளைக்கு எத்தனை தடவை போகுது? | Any vomiting? How many times a day? |
| Mother | வாந்தி இல்லை டாக்டர், ஒரு நாளைக்கு நாலு அஞ்சு தடவை போகுது. | No vomiting, four or five times a day. |
| Mother | வயிறு வலிக்குதுன்னு அழறான் டாக்டர். | He cries that his stomach hurts. |
| Doctor | Write parchi. → Diagnosis acute gastroenteritis. Syp Calpol 250 TDS for 3 days after food. Tab Ciplox 500 BD for 5 days. ORS SOS after every loose motion. | |
| ParchiFlow | Doctor, Ciprofloxacin is not recommended for a 6-year-old. Shall I replace it with Zinc 20 mg for 14 days? | |
| Doctor | Yes, change it. | |
| ParchiFlow | Swapped. Zinc 20 mg, once a day for 14 days. | |
| Doctor | Done parchi | |
| ParchiFlow | Prescription synced. Family instructions are ready in Tamil. | |

### తెలుగు Telugu · sore throat
| Who | Says | Meaning |
|---|---|---|
| Doctor | ParchiFlow, new patient | |
| Patient | డాక్టర్ గారు, రెండు రోజులుగా గొంతు నొప్పి, దగ్గు ఉంది. | Doctor, sore throat for two days, and a cough. |
| Doctor | జ్వరం ఉందా? ఆయాసం ఉందా? | Fever? Breathlessness? |
| Patient | కొంచెం జ్వరం ఉంది, ఆయాసం లేదు. | A little fever, no breathlessness. |
| Doctor | Write parchi. → Diagnosis pharyngitis. Tab Azithro 500 OD for 3 days after food. Tab Levocet 5 HS for 5 days. | |
| ParchiFlow | Doctor, did you mean Azithromycin 500mg or Erythromycin? | |
| Doctor | Azithromycin. → Delete line 2. → Override because tonsils have pus. | |
| ParchiFlow | Understood. Azithromycin stays; your reason is logged. | |
| Doctor | Done parchi | |
| ParchiFlow | Prescription synced. Family instructions are ready in Telugu. | |

### ગુજરાતી Gujarati · allergy
| Who | Says | Meaning |
|---|---|---|
| Doctor | ParchiFlow, new patient | |
| Patient | ડૉક્ટર સાહેબ, ત્રણ દિવસથી ગળામાં દુખાવો છે અને તાવ આવે છે. | Doctor, my throat has hurt for three days and I get fever. |
| Doctor | ગળવામાં તકલીફ થાય છે? ખાંસી છે? | Trouble swallowing? Cough? |
| Patient | હા, ગળવામાં તકલીફ થાય છે, ખાંસી નથી. | Yes, it hurts to swallow; no cough. |
| Doctor | Write parchi. → Diagnosis acute tonsillitis. Tab Augmentin 625 BD for 5 days after food. Tab Panto 40 OD for 5 days before food. | |
| ParchiFlow | Doctor, I may have misheard line 2. Did you mean Pan 40 or Pan-D 40? | |
| Doctor | Yes, Pan 40. | |
| ParchiFlow | Doctor, Amoxicillin clavulanate conflicts with the recorded allergy. Shall I drop it from the prescription? | |
| Doctor | Yes, drop it. | |
| ParchiFlow | Dropped. If an antibiotic is needed, choose a non-penicillin. | |
| Doctor | Add Tab Azithral 500 OD for 3 days after food. → Done parchi | |
| ParchiFlow | Prescription synced. Family instructions are ready in Gujarati. | |

### മലയാളം Malayalam · diabetic
| Who | Says | Meaning |
|---|---|---|
| Doctor | ParchiFlow, new patient | |
| Patient | ഡോക്ടർ, അഞ്ചു ദിവസമായി പനിയും ദേഹം മുഴുവൻ വേദനയും ഉണ്ട്. | Doctor, fever for five days and pain all over the body. |
| Doctor | തലവേദന ഉണ്ടോ? കണ്ണിന്റെ പുറകിൽ വേദന ഉണ്ടോ? | Headache? Pain behind the eyes? |
| Patient | ഉണ്ട് ഡോക്ടർ, തലവേദനയും കണ്ണിന്റെ പുറകിൽ വേദനയും ഉണ്ട്. | Yes doctor, headache and pain behind the eyes. |
| Doctor | Write parchi. → Diagnosis suspected dengue. Tab Brufen 400 TDS for 3 days after food. Tab Glycomate 500 BD for 30 days after food. | |
| ParchiFlow | Doctor, did you mean Metformin 500mg or Metronidazole? | |
| Doctor | Glycomet. | |
| ParchiFlow | Doctor, Ibuprofen may worsen bleeding in suspected dengue. Shall I replace it with Paracetamol 650? | |
| Doctor | Yes, change it. | |
| ParchiFlow | Swapped. Paracetamol 650, three times a day. | |
| Doctor | Advise CBC and Dengue NS1 test. → Done parchi | |
| ParchiFlow | Prescription synced. Family instructions are ready in Malayalam. | |

## Live mic in these languages

Language dropdown → pick **ಕನ್ನಡ / தமிழ் / తెలుగు / ગુજરાતી / മലയാളം**; Chrome then transcribes that
language in its own script, and dictation switches to English by itself. Speak the patient and
doctor lines above. "ParchiFlow, new patient" keeps the picked language for the next patient.
If "Write parchi" isn't caught, press **W**; "Done parchi", press **D**.

## If a judge asks

- **"Who wrote the translations?"** Instruction strings and symptom words are ours, reviewed for the
  demo; a native-speaking clinician should review them before real use (same as the Hindi/Marathi
  packs). The clinical rules never depend on the language: they run on the structured parchi.
- **"Does the doctor have to speak English?"** No: questions in the patient's language are read
  (the nudges tick ✓ from the Kannada/Malayalam questions). Drug dictation stays in English because
  that's how brand names, doses and frequencies are spoken in every Indian OPD.
