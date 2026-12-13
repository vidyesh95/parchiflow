import type { ReactNode } from "react";
import "./deck-print.css";

export const metadata = { title: "ParchiFlow — Pitch Deck" };

const TOTAL = 20;

function Slide({
  n,
  title,
  kicker,
  className,
  children,
}: {
  n: number;
  title?: string;
  kicker?: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section className={`slide ${className ?? ""}`.trim()} aria-label={`Slide ${n}`}>
      {kicker ? <p className="kicker">{kicker}</p> : null}
      {title ? <h1>{title}</h1> : null}
      <div className="body">{children}</div>
      <div className="footer">
        <span>ParchiFlow · Voice-first clinical copilot for Indian OPDs</span>
        <span>
          ParchiFlow · {n}/{TOTAL}
        </span>
      </div>
    </section>
  );
}

function GlossaryTable({ rows }: { rows: [string, string, string][] }) {
  return (
    <table className="compact glossary">
      <thead>
        <tr>
          <th style={{ width: "15%" }}>Short form</th>
          <th style={{ width: "40%" }}>Full form</th>
          <th>What it means</th>
        </tr>
      </thead>
      <tbody>
        {rows.map(([short, full, meaning]) => (
          <tr key={short}>
            <td>{short}</td>
            <td>{full}</td>
            <td>{meaning}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export default function DeckPage() {
  return (
    <main className="deck">
      {/* 1. Title */}
      <section className="slide title-slide" aria-label="Slide 1">
        <p className="kicker">Scaler × Wispr · India Runs on Voice · Finale</p>
        <h1>ParchiFlow</h1>
        <p className="tagline">&ldquo;Speak the consult. Skip the typing.&rdquo;</p>
        <p className="lede">
          A voice-first clinical copilot and smart prescription engine for Indian OPDs. Hindi,
          Marathi, Kannada, Tamil, Telugu, Gujarati, Malayalam, English and Hinglish in, a
          safety-checked parchi out.
        </p>
        <p className="lede">Vidyesh Churi</p>
        <p className="lede">
          Live: <a href="https://parchiflow.vercel.app">parchiflow.vercel.app</a> · Code:{" "}
          <a href="https://github.com/vidyesh95/parchiflow">github.com/vidyesh95/parchiflow</a>
        </p>
        <div className="footer">
          <span>Hackathon prototype. Not for clinical use.</span>
          <span>ParchiFlow · 1/{TOTAL}</span>
        </div>
      </section>

      {/* 2. Problem */}
      <Slide n={2} kicker="The problem" title="60–100 parchis a day, about 2 minutes each">
        <div className="stat-grid" style={{ marginBottom: 22 }}>
          <div className="stat">
            <div className="big">60–100</div>
            <div className="label">patients a day in a busy solo OPD, every working day</div>
          </div>
          <div className="stat">
            <div className="big">~2 min</div>
            <div className="label">per consultation in India (BMJ Open 2017)</div>
          </div>
          <div className="stat">
            <div className="big">~1 hour</div>
            <div className="label">
              a day writing or typing parchis (our estimate: 30–60 s × 80 patients = 40–80 min)
            </div>
          </div>
        </div>
        <ul style={{ fontSize: 21, gap: 7 }}>
          <li>
            <strong>Two bad choices:</strong> an illegible handwritten parchi, or an EMR that pulls
            the doctor&rsquo;s eyes to the screen.
          </li>
          <li>
            <strong>Patients pay for it:</strong> unreadable handwriting leads to dispensing errors
            and chemist calls; the paper slip gets lost; nothing reaches their ABDM record.
          </li>
          <li>
            <strong>No time for a safety check:</strong> look-alike drugs and child doses rest on
            memory alone, at patient 70 as at patient 1.
          </li>
          <li>
            <strong>Generic dictation breaks</strong> on Hinglish, brand names and shorthand (OD,
            BD, TDS, 1-0-1).
          </li>
        </ul>
        <p className="note" style={{ marginTop: 10 }}>
          Consultation length: Irving et al., BMJ Open 2017. Daily load: what busy OPD clinics
          report; no national figure. Time spent writing: our estimate, measured in the pilot.
        </p>
      </Slide>

      {/* 3. User and evidence */}
      <Slide
        n={3}
        kicker="Who we serve"
        title="Our user: a solo family doctor with a full waiting room"
      >
        <div className="cols" style={{ gap: 28 }}>
          <div className="stage">
            <div className="tag">Persona (illustrative, not a real doctor)</div>
            <ul style={{ fontSize: 20, gap: 8 }}>
              <li>
                <strong>Family doctor (general physician)</strong> with a private OPD in a tier-1/2
                city such as Virar, near Mumbai. One compounder. 60–100 patients a day.
              </li>
              <li>
                Talks to patients in English, Hindi or Marathi, usually mixed. Writes the parchi by
                hand.
              </li>
              <li>
                <strong>Wants:</strong> a legible parchi, no typing, no extra minutes, and a second
                pair of eyes on patient 70.
              </li>
              <li>
                <strong>Won&rsquo;t accept:</strong> a new device, a bill before it proves itself,
                or an AI that decides for them.
              </li>
            </ul>
          </div>
          <div className="stage">
            <div className="tag">Evidence so far, honestly</div>
            <ul style={{ fontSize: 20, gap: 8 }}>
              <li>
                <strong>Founder-tested only, no doctor feedback yet:</strong> tested end to end,
                speaking both doctor and patient, in English, Hindi, Marathi and Hinglish.
              </li>
              <li>
                <strong>37-case regression set</strong> (commands, clinical, adversarial) gates
                every release.
              </li>
              <li>
                <strong>Market signal:</strong> doctors already adopt voice and EMR tools (Eka Care
                claims 90K+ doctors, HealthPlix 14K+).
              </li>
            </ul>
          </div>
        </div>
      </Slide>

      {/* 4. Market */}
      <Slide n={4} kicker="Market (bottom-up, estimates)" title="₹60–90 Cr a year from 50K clinics">
        <table>
          <thead>
            <tr>
              <th style={{ width: "28%" }}>Layer</th>
              <th style={{ width: "40%" }}>Definition</th>
              <th>Size (estimate)</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>Total market (TAM: Total Addressable Market)</td>
              <td>Registered modern-medicine (MBBS) doctors in India</td>
              <td>~1.3M (13 lakh) doctors</td>
            </tr>
            <tr>
              <td>Market we can serve (SAM: Serviceable Available Market)</td>
              <td>High-volume private OPD clinics</td>
              <td>~450K (4.5 lakh) clinics</td>
            </tr>
            <tr>
              <td>What we can win (SOM: Serviceable Obtainable Market)</td>
              <td>Tier-1/2 clinics on a ₹999–1,499 monthly subscription</td>
              <td>50K clinics ≈ ₹60–90 Cr a year</td>
            </tr>
          </tbody>
        </table>
        <p className="note">
          All figures are our own estimates for pitch purposes, not audited market data. 50K ×
          ₹999–1,499 × 12 months.
        </p>
      </Slide>

      {/* 5. Adoption and GTM */}
      <Slide
        n={5}
        kicker="Adoption and go-to-market (our assumptions)"
        title="Realistic: ~3,000 paying clinics in 3 years"
      >
        <div className="stat-grid" style={{ marginBottom: 22 }}>
          <div className="stat">
            <div className="big">100</div>
            <div className="label">pilot clinics in Virar and Mumbai, 90 days, free</div>
          </div>
          <div className="stat">
            <div className="big">~200</div>
            <div className="label">
              paying of ~1,000 active clinics by month 12 (≈ ₹24–36 L a year)
            </div>
          </div>
          <div className="stat">
            <div className="big">~3,000</div>
            <div className="label">paying of ~10,000 active by year 3 (≈ ₹3.6–5.4 Cr a year)</div>
          </div>
        </div>
        <div className="cols" style={{ gap: 32 }}>
          <ul style={{ fontSize: 20, gap: 8 }}>
            <li>
              <strong>Why they pay:</strong> free up to 30 consults a day; our user sees 60–100, so
              the cap hits by mid-morning.
            </li>
            <li>
              <strong>Conversion assumed 20–30%</strong> of active clinics, at ₹999–1,499 a month.
              The pilot measures it.
            </li>
          </ul>
          <ul style={{ fontSize: 20, gap: 8 }}>
            <li>
              <strong>IMA chapters and clinic associations:</strong> demos at CME events.
            </li>
            <li>
              <strong>Pharma medical reps and diagnostic labs</strong> as channels.
            </li>
            <li>
              <strong>Compounder-led setup</strong> in under a day.
            </li>
          </ul>
        </div>
        <p className="note">
          Assumptions to test, not traction. The 50K clinics on the market slide are a ceiling, not
          a forecast.
        </p>
      </Slide>

      {/* 6. Why switch */}
      <Slide n={6} kicker="Competitive edge" title="Why a doctor switches, and why voice">
        <table className="compact" style={{ fontSize: 18, marginBottom: 18 }}>
          <thead>
            <tr>
              <th style={{ width: "34%" }}>How they do it today</th>
              <th>What it costs them</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>Handwritten parchi</td>
              <td>Fast, but illegible; no record; no safety check</td>
            </tr>
            <tr>
              <td>EMR, typed by the doctor or compounder</td>
              <td>A record, but eyes on the screen and slower consults</td>
            </tr>
            <tr>
              <td>Phone keyboard or generic dictation</td>
              <td>Breaks on Hinglish, brand names and OD / BD / TDS; no safety check</td>
            </tr>
          </tbody>
        </table>
        <div className="cols" style={{ gap: 32 }}>
          <div>
            <p className="kicker" style={{ fontSize: 16 }}>
              Why switch
            </p>
            <ul style={{ fontSize: 19, gap: 6 }}>
              <li>As fast as handwriting, zero keystrokes</li>
              <li>Printed, legible parchi and a WhatsApp copy in the patient&rsquo;s language</li>
              <li>A safety check that asks before it prints</li>
              <li>Free below 30 consults a day; runs in a browser, no new device</li>
            </ul>
          </div>
          <div>
            <p className="kicker" style={{ fontSize: 16 }}>
              Why voice fits
            </p>
            <ul style={{ fontSize: 19, gap: 6 }}>
              <li>The doctor already talks through every consult; we use what is said anyway</li>
              <li>Hands and eyes stay on the patient</li>
              <li>Hinglish and shorthand are how OPDs speak; typing them is the slow part</li>
              <li>Patients hear their instructions in their own language</li>
            </ul>
          </div>
        </div>
      </Slide>

      {/* 7. Competition */}
      <Slide
        n={7}
        kicker="Competition and moat"
        title="Doctors already want voice. We add the gate that asks."
      >
        <table className="compact" style={{ fontSize: 15 }}>
          <thead>
            <tr>
              <th style={{ width: "15%" }}>Player</th>
              <th style={{ width: "17%" }}>Voice prescription</th>
              <th style={{ width: "17%" }}>Indian languages</th>
              <th style={{ width: "19%" }}>Drug-safety check</th>
              <th style={{ width: "16%" }}>Patient-language output</th>
              <th>Who it serves</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>Eka Care</td>
              <td>Yes (EkaScribe)</td>
              <td>15+ (their claim)</td>
              <td>Interaction alerts in the doctor&rsquo;s view</td>
              <td>Not found</td>
              <td>EMR; 90K+ doctors (claim); NHA public-hospital scribe</td>
            </tr>
            <tr>
              <td>HealthPlix</td>
              <td>Yes (H.A.L.O, Sarvam STT)</td>
              <td>English, Hindi; more planned</td>
              <td>Not described</td>
              <td>Not found</td>
              <td>EMR; 14K+ doctors</td>
            </tr>
            <tr>
              <td>Augnito</td>
              <td>Dictation, ambient</td>
              <td>English found</td>
              <td>Not described</td>
              <td>No</td>
              <td>Hospitals, quote-based</td>
            </tr>
            <tr>
              <td>Global scribes</td>
              <td>Yes (Abridge, Dragon Copilot, Nabla, Suki)</td>
              <td>Mostly English; some Hindi</td>
              <td>Not described</td>
              <td>Nabla: patient summary</td>
              <td>US/Europe, ~$200–600/month (est.)</td>
            </tr>
            <tr>
              <td>ParchiFlow</td>
              <td>Voice-first, zero keystrokes</td>
              <td>8 + Hinglish, live interpreter</td>
              <td>Stops and asks before the parchi prints</td>
              <td>Family page + WhatsApp in their language</td>
              <td>Solo high-volume OPD; free up to 30 consults/day</td>
            </tr>
          </tbody>
        </table>
        <ul style={{ fontSize: 16, gap: 3, marginTop: 8 }}>
          <li>
            <strong>Hard to copy:</strong> trust (a gate that asks, cites ICMR and NVBDCP, logs
            every override), data (each misheard brand the pilot corrects becomes a test) and
            distribution (IMA, pharma reps, compounders).
          </li>
          <li>
            <strong>Honest view:</strong> incumbents could copy the gate. Our bet: be the safety
            layer, for solo clinics directly and for EMRs as an API.
          </li>
        </ul>
        <p className="note" style={{ fontSize: 13 }}>
          Public sources checked 12 Dec 2026. &ldquo;Not found / not described&rdquo; means no
          public claim we could find, not proof of absence.
        </p>
      </Slide>

      {/* 8. Solution */}
      <Slide n={8} kicker="The solution" title="One voice flow, three stages. Zero keystrokes.">
        <div className="stat-grid" style={{ marginTop: 8 }}>
          <div className="stage">
            <div className="tag">Stage 1</div>
            <h2>Ambient listening</h2>
            <p>
              Silent during the consult. Builds a diarized timeline, symptom chips and clinical
              nudges (for example, dengue red flags).
            </p>
          </div>
          <div className="stage">
            <div className="tag">Stage 2</div>
            <h2>Dictate the parchi</h2>
            <p>
              Say &ldquo;Write parchi&rdquo; or &ldquo;Prescription likho&rdquo;. Speech becomes a
              structured prescription line by line.
            </p>
          </div>
          <div className="stage">
            <div className="tag">Stage 3</div>
            <h2>Review, then confirm</h2>
            <p>
              "Done parchi" syncs; 10 seconds of silence only asks the doctor to confirm. Sync
              happens
              <strong> only if there are zero safety flags</strong>. Then print, WhatsApp or ABDM
              FHIR.
            </p>
          </div>
        </div>
        <p className="lede" style={{ marginTop: 28 }}>
          Corrections are spoken too: &ldquo;Azithromycin 500&rdquo;, &ldquo;Line 2 hatao&rdquo;,
          &ldquo;Done parchi&rdquo;.
        </p>
      </Slide>

      {/* 9. Built vs APIs */}
      <Slide n={9} kicker="Technical depth" title="What we built, and what we call">
        <div className="cols" style={{ gridTemplateColumns: "1fr 1.6fr", gap: 24 }}>
          <div className="box dashed">
            <h3>APIs we call (optional or replaceable)</h3>
            <ul style={{ fontSize: 18, gap: 8 }}>
              <li>
                <strong>Chrome Web Speech:</strong> speech to text (en / hi / mr)
              </li>
              <li>
                <strong>Gemini Flash-Lite:</strong> understands messy mixed-language lines;
                translates for the interpreter
              </li>
              <li>
                <strong>Gnani and Gemini TTS:</strong> voices; scripted prompts pre-recorded
              </li>
            </ul>
          </div>
          <div className="box">
            <h3>Built by us (runs on the laptop, no key)</h3>
            <ul style={{ fontSize: 18, gap: 6 }}>
              <li>
                <strong>Voice state machine:</strong> listen, dictate, safety hold, confirm, commit;
                spoken commands and yes / no answers
              </li>
              <li>
                <strong>Clinical engine:</strong> 87-symptom lexicon (en / hi / mr / Hinglish), Rx
                parser for brands, doses, 1-0-1, OD / BD / TDS; 55-drug Jan Aushadhi database
              </li>
              <li>
                <strong>Safety gate:</strong> 26 cited rules, look-alike pairs, dose and mg/kg
                ceilings, duplicates; re-checks every AI row
              </li>
              <li>
                <strong>Echo guard and noise gate</strong>, so it never hears itself
              </li>
              <li>
                <strong>Hash-chained record</strong>, ABDM FHIR R4 bundle, follow-up QR on the paper
              </li>
            </ul>
          </div>
        </div>
        <div className="flag" style={{ marginTop: 16, fontSize: 18 }}>
          <strong>End to end by voice:</strong> doctor and patient talk → symptoms and nudges →
          &ldquo;Write parchi&rdquo; → dictated lines → ParchiFlow asks aloud about a misheard or
          unsafe drug → &ldquo;Haan, hata do&rdquo; → &ldquo;Done parchi&rdquo; → printed parchi and
          WhatsApp in the patient&rsquo;s language. Zero keystrokes.
        </div>
      </Slide>

      {/* 10. Safety */}
      <Slide
        n={10}
        className="safety"
        kicker="The differentiator"
        title="Safety by design: a deterministic gate"
      >
        <div className="cols" style={{ gap: 32 }}>
          <ul style={{ fontSize: 22, gap: 10 }}>
            <li>
              <strong>The validator is the sole authority.</strong> Every row, local or LLM, is
              re-checked.
            </li>
            <li>
              <strong>LASA pairs:</strong> Azithromycin / Erythromycin, Metformin / Metronidazole,
              Glimepiride / Glipizide, Losartan / Valsartan.
            </li>
            <li>
              <strong>Daily dose ceilings</strong> plus paediatric mg/kg/day ceilings. Never an
              adult fallback.
            </li>
            <li>
              <strong>Also flagged:</strong> unknown drug, low-confidence match, duplicates.
            </li>
          </ul>
          <div className="col">
            <div className="flag">
              <strong>Any flag freezes the countdown ring</strong>, turns the row amber and speaks a
              prompt. Resolve by voice (&ldquo;Azithromycin 500&rdquo;, &ldquo;Line 2 hatao&rdquo;)
              or by tap.
            </div>
            <div className="flag">
              <strong>LLM output is capped</strong> below the LASA confidence floor, so an AI
              suggestion can never silently pass a look-alike check.
            </div>
            <div className="flag">
              <strong>Round-1 risk: blind auto-sync is dangerous.</strong> Answer: a confirmation
              gate. Commit is impossible while a flag is open.
            </div>
          </div>
        </div>
      </Slide>

      {/* 11. Architecture */}
      <Slide n={11} kicker="How it works" title="Architecture: local first, LLM optional">
        <div className="flow">
          <div className="col">
            <div className="box">
              <h3>Mic input</h3>
              Web Audio analyser + noise gate. Web Speech with automatic en / hi / mr detection;
              English record, bilingual WhatsApp.
            </div>
            <div className="box">
              <h3>Simulators</h3>9 scripted consults
            </div>
            <div className="box">
              <h3>Wispr Flow text</h3>
              Command bar
            </div>
          </div>
          <div className="arrow">→</div>
          <div className="col">
            <div className="box">
              <h3>TTS echo guard</h3>
              Drops the app&rsquo;s own spoken prompts
            </div>
            <div className="box dark">
              <h3>State machine</h3>
              IDLE → LISTENING → DICTATING → REVIEW or SAFETY_HOLD → COMMITTED
            </div>
            <div className="box">
              <h3>Local Clinical Engine</h3>
              Lexicon (87 OPD symptoms, en / hi / mr / Hinglish), Rx parser, 55-drug Jan Aushadhi
              DB, 26 safety rules.
            </div>
            <div className="box dashed">
              <h3>Gemini 3.5 Flash-Lite (cloud)</h3>
              Speech understanding, translation
            </div>
          </div>
          <div className="arrow">→</div>
          <div className="col">
            <div className="box">
              <h3>Dual-column parchi</h3>
              Brand vs generic
            </div>
            <div className="box">
              <h3>A4 OPD case paper</h3>
              Bilingual · follow-up QR
            </div>
            <div className="box">
              <h3>WhatsApp share</h3>
              wa.me link (simulated send)
            </div>
            <div className="box">
              <h3>ABDM FHIR R4 Bundle</h3>
              Composition, Patient, MedicationRequest, ServiceRequest and more (generated locally)
            </div>
          </div>
        </div>
      </Slide>

      {/* 12. Jan Aushadhi */}
      <Slide
        n={12}
        kicker="Patient impact"
        title="Jan Aushadhi: show the generic saving on every parchi"
      >
        <div className="stat-grid" style={{ marginBottom: 24 }}>
          <div className="stat">
            <div className="big">₹136</div>
            <div className="label">saved on the fever case (68% of the brand cost)</div>
          </div>
          <div className="stat">
            <div className="big">₹140</div>
            <div className="label">saved on the gastric case (68% of the brand cost)</div>
          </div>
          <div className="stat">
            <div className="big">55</div>
            <div className="label">OPD drugs with brand and generic prices (approximate)</div>
          </div>
        </div>
        <ul>
          <li>
            <strong>Dual-column parchi:</strong> branded medicine beside its generic equivalent,
            course-scaled cost.
          </li>
          <li>
            <strong>Bilingual instructions</strong> in Devanagari (Hindi and Marathi) printed on the
            parchi.
          </li>
          <li>Demo figures come from the built-in simulator scenarios.</li>
        </ul>
      </Slide>

      {/* 13. Demo */}
      <Slide n={13} kicker="Live demo" title="What judges can try, no API key needed">
        <table>
          <thead>
            <tr>
              <th style={{ width: "30%" }}>Try this</th>
              <th>What it shows</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>Simulator: Fever, Hinglish</td>
              <td>
                Symptom timeline, dengue nudges, Dolo / Pan-D dictation, generic savings, Done
                parchi to sync
              </td>
            </tr>
            <tr>
              <td>Simulator: Gastric, Marathi</td>
              <td>
                Marathi idioms, red-flag nudges, H. pylori lab suggestion, Marathi Devanagari
                instructions
              </td>
            </tr>
            <tr>
              <td>Simulator: Noisy clinic</td>
              <td>
                Noise gate, azithromycin LASA prompt, paracetamol 2000 TDS overdose hold, voice
                fixes
              </td>
            </tr>
            <tr>
              <td>Patient context switcher</td>
              <td>Age and weight drive the dose check, including paediatric limits</td>
            </tr>
            <tr>
              <td>Wispr Flow text bar</td>
              <td>Dictate or type commands when no mic is available</td>
            </tr>
            <tr>
              <td>Scan old parchi → Try sample paper</td>
              <td>
                Follow-up from the paper&rsquo;s QR, no database; &ldquo;Repeat medicines&rdquo; is
                re-checked (a toddler&rsquo;s cough syrup is held)
              </td>
            </tr>
          </tbody>
        </table>
        <p className="lede" style={{ marginTop: 22 }}>
          Try it: <strong>parchiflow.vercel.app</strong> (or{" "}
          <strong>docker compose up --build</strong>, then localhost:3000).
        </p>
      </Slide>

      {/* 14. Dependencies */}
      <Slide
        n={14}
        kicker="Dependencies and unit economics"
        title="Every third party has a fallback"
      >
        <table style={{ fontSize: 18 }}>
          <thead>
            <tr>
              <th style={{ width: "16%" }}>Layer</th>
              <th style={{ width: "42%" }}>Today / next</th>
              <th>Fallback</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>STT</td>
              <td>Browser Web Speech now; Sarvam, Whisper or Indic-Conformer next</td>
              <td>Simulators and text command bar</td>
            </tr>
            <tr>
              <td>LLM</td>
              <td>Gemini Flash (optional)</td>
              <td>Local Clinical Engine, always on</td>
            </tr>
            <tr>
              <td>TTS</td>
              <td>
                Gnani voices (doctor, patient, interpreter) and Gemini TTS (ParchiFlow&rsquo;s
                voice); demo lines pre-recorded
              </td>
              <td>Browser speechSynthesis voice, then on-screen amber prompt and tap</td>
            </tr>
            <tr>
              <td>ABDM</td>
              <td>Sandbox (sync simulated today)</td>
              <td>FHIR R4 bundle generated locally</td>
            </tr>
            <tr>
              <td>WhatsApp</td>
              <td>Business API (wa.me share today)</td>
              <td>Print the A4 case paper</td>
            </tr>
          </tbody>
        </table>
        <ul style={{ fontSize: 19, gap: 6, marginTop: 14 }}>
          <li>
            <strong>Unit cost:</strong> ~₹0.35–0.60 per 3-minute consult (estimate).
          </li>
          <li>
            <strong>Offline:</strong> the clinical engine, safety gate, simulators and pre-recorded
            voices run with no internet and no API key.
          </li>
        </ul>
      </Slide>

      {/* 15. Risks */}
      <Slide n={15} kicker="Risks and challenges" title="What could go wrong, and our fallback">
        <table className="compact" style={{ fontSize: 16.5 }}>
          <thead>
            <tr>
              <th style={{ width: "20%" }}>Risk</th>
              <th style={{ width: "48%" }}>Fallback</th>
              <th>Where it stands</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>Voice or AI service down (Chrome speech, Gemini, Gnani)</td>
              <td>
                Parser, safety rules and record run on the laptop with no key; type or use the Wispr
                Flow bar if the mic fails; browser voice plus an on-screen prompt if TTS fails
              </td>
              <td>Works today with no key and no internet (simulators, safety, scripted voices)</td>
            </tr>
            <tr>
              <td>Speech errors in noisy, multilingual OPDs</td>
              <td>
                Misheard or look-alike drugs are confirmed out loud before the safety check; noise
                gate; echo filter
              </td>
              <td>Working today; Indic ASR partner next</td>
            </tr>
            <tr>
              <td>A missed or wrong safety warning</td>
              <td>
                Deterministic rules, doctor decides, every override logged; unknown drugs flagged,
                never guessed; 37-case regression gate
              </td>
              <td>55 drugs, 26 rules citing ICMR, NVBDCP, labels; clinician sign-off next</td>
            </tr>
            <tr>
              <td>API cost</td>
              <td>
                Parsing and safety are free on the laptop; browser speech is free; cloud only for
                hard lines; clinic box later
              </td>
              <td>
                Estimate ~₹0.35–0.60 a consult = ₹730–1,250 a month at 80 a day, close to our price.
                Pilot measures it
              </td>
            </tr>
            <tr>
              <td>Consent and privacy (DPDP; software as a medical device)</td>
              <td>Decision support only, no efficacy claims; no audio stored; records on device</td>
              <td>Patient consent step in the pilot build; regulatory advice before claims</td>
            </tr>
            <tr>
              <td>Doctors don&rsquo;t change habits</td>
              <td>
                Zero keystrokes, same printed parchi, compounder-led onboarding in under a day
              </td>
              <td>Pilot KPI: ≥70% consults with zero typing</td>
            </tr>
          </tbody>
        </table>
      </Slide>

      {/* 16. Unknowns */}
      <Slide
        n={16}
        kicker="Risks · what we don’t know yet"
        title="What we don’t know yet, and how we find out"
      >
        <table className="compact" style={{ fontSize: 17 }}>
          <thead>
            <tr>
              <th style={{ width: "27%" }}>Unknown</th>
              <th style={{ width: "33%" }}>Why it matters</th>
              <th>How we find out</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>Do real doctors want it?</td>
              <td>Only the founder has tested it, playing both doctor and patient</td>
              <td>The 100-clinic pilot: weekly use and what doctors tell us</td>
            </tr>
            <tr>
              <td>Will solo doctors pay ₹999–1,499 a month?</td>
              <td>The revenue model rests on it</td>
              <td>Pilot: conversion after the free cap, at 30 and 90 days</td>
            </tr>
            <tr>
              <td>Speech accuracy in a loud OPD</td>
              <td>Measured on scripts and rehearsals, not real clinics</td>
              <td>Pilot KPI: under 5% manual edits on drug or dose</td>
            </tr>
            <tr>
              <td>Prompt fatigue</td>
              <td>A safety check that gets ignored protects no one</td>
              <td>Log every prompt, answer and override; weekly clinician review</td>
            </tr>
            <tr>
              <td>Real cost per consult</td>
              <td>Sets our gross margin</td>
              <td>Measure cost per minute and delay in the pilot</td>
            </tr>
            <tr>
              <td>Where regulators draw the line</td>
              <td>Decision support may need certification before clinical claims</td>
              <td>Regulatory advice before any claim; clinician review of the 26 rules</td>
            </tr>
          </tbody>
        </table>
      </Slide>

      {/* 17. KPIs */}
      <Slide n={17} kicker="90-day pilot" title="How we will prove it: 100 clinics, 7 KPIs">
        <div className="stat-grid" style={{ gridTemplateColumns: "repeat(4, 1fr)", gap: 16 }}>
          <div className="stat">
            <div className="big" style={{ fontSize: 48 }}>
              100
            </div>
            <div className="label">pilot clinics</div>
          </div>
          <div className="stat">
            <div className="big" style={{ fontSize: 48 }}>
              ≥70%
            </div>
            <div className="label">consultations with zero typing</div>
          </div>
          <div className="stat">
            <div className="big" style={{ fontSize: 48 }}>
              &lt;20 s
            </div>
            <div className="label">dictation to print</div>
          </div>
          <div className="stat">
            <div className="big" style={{ fontSize: 48 }}>
              &lt;5%
            </div>
            <div className="label">manual edit rate on drug or dose</div>
          </div>
          <div className="stat">
            <div className="big" style={{ fontSize: 48 }}>
              &gt;60%
            </div>
            <div className="label">ABHA-linked and WhatsApp delivered</div>
          </div>
          <div className="stat">
            <div className="big" style={{ fontSize: 48 }}>
              80%
            </div>
            <div className="label">drop in pharmacy clarification calls</div>
          </div>
          <div className="stat">
            <div className="big" style={{ fontSize: 48 }}>
              ≥30%
            </div>
            <div className="label">generic uptake</div>
          </div>
        </div>
      </Slide>

      {/* 18. Roadmap */}
      <Slide n={18} kicker="Roadmap" title="Next: from prototype to a Mumbai pilot">
        <ul>
          <li>
            <strong>Production STT: Gemini 3.5 Transcribe Live</strong>, streaming with Indic
            code-switching and drug-name biasing (Dolo 650, Pan-D, Azithral), replacing browser Web
            Speech.
          </li>
          <li>
            <strong>Compounder-desk vitals pre-fill</strong> for weight-based dosing, and{" "}
            <strong>chemist strip check</strong> against the parchi.
          </li>
          <li>
            <strong>Hybrid clinic box</strong> for low connectivity: offline Indic speech and an
            open Gemma model on one shared box per PHC cluster, cloud only for hard cases.
          </li>
          <li>
            <strong>True speaker diarization</strong>, replacing today&rsquo;s heuristic.
          </li>
          <li>
            <strong>ABDM M1 / M2 / M3 certification</strong> and{" "}
            <strong>real WhatsApp Business API</strong> delivery, replacing the simulations.
          </li>
          <li>
            <strong>Live clinic pilot in Virar and Mumbai.</strong>
          </li>
        </ul>
        <p className="note" style={{ marginTop: 12 }}>
          Vidyesh Churi · Live: parchiflow.vercel.app · Code: github.com/vidyesh95/parchiflow
          <br />
          Prototype for a hackathon. Not for clinical use.
        </p>
      </Slide>

      {/* 19. Glossary: market, business and clinic */}
      <Slide
        n={19}
        kicker="Appendix · short forms (1 of 2)"
        title="Short forms: market, business and clinic"
      >
        <GlossaryTable
          rows={[
            ["TAM", "Total Addressable Market", "Everyone who could ever use it"],
            [
              "SAM",
              "Serviceable Available Market",
              "The part of that market we can actually serve",
            ],
            ["SOM", "Serviceable Obtainable Market", "The share we can realistically win"],
            ["KPI", "Key Performance Indicator", "A number that shows whether the pilot works"],
            ["K / M", "Thousand / million", "50K = 50,000; 1.3M = 13 lakh"],
            ["L / Cr", "Lakh / crore", "1 lakh = 1,00,000; 1 crore = 1,00,00,000"],
            [
              "OPD",
              "Outpatient Department",
              "Walk-in consults; the patient goes home the same day",
            ],
            [
              "EMR",
              "Electronic Medical Record",
              "Clinic software where notes and prescriptions are typed",
            ],
            ["MBBS", "Bachelor of Medicine, Bachelor of Surgery", "India's basic medical degree"],
            [
              "OD / BD / TDS",
              "Once / twice / three times a day",
              "Dose timing doctors write on the parchi",
            ],
            [
              "1-0-1",
              "Morning – afternoon – night",
              "1 tablet morning, none afternoon, 1 at night",
            ],
            ["LASA", "Look-Alike, Sound-Alike", "Drug names that are easy to confuse"],
            ["IMA", "Indian Medical Association", "India's largest doctors' association"],
            ["CME", "Continuing Medical Education", "Training events that doctors attend"],
            ["PHC", "Primary Health Centre", "Government clinic serving a group of villages"],
            [
              "Tier-1 / Tier-2",
              "City size bands",
              "Tier-1: big metros like Mumbai; tier-2: smaller cities like Nashik",
            ],
          ]}
        />
      </Slide>

      {/* 20. Glossary: health system, research and technology */}
      <Slide
        n={20}
        kicker="Appendix · short forms (2 of 2)"
        title="Short forms: health system and technology"
      >
        <GlossaryTable
          rows={[
            [
              "ABDM",
              "Ayushman Bharat Digital Mission",
              "India's national digital health programme",
            ],
            ["ABHA", "Ayushman Bharat Health Account", "The patient's digital health ID"],
            [
              "M1 / M2 / M3",
              "ABDM milestones 1, 2 and 3",
              "Health ID, then sharing records, then fetching them",
            ],
            [
              "FHIR R4",
              "Fast Healthcare Interoperability Resources, Release 4",
              "Standard file format for health records",
            ],
            ["NHA", "National Health Authority", "Government body that runs ABDM"],
            [
              "ICMR",
              "Indian Council of Medical Research",
              "Source of national treatment guidelines",
            ],
            [
              "NVBDCP",
              "National Vector Borne Disease Control Programme",
              "Publishes India's dengue guidelines",
            ],
            [
              "BMJ",
              "British Medical Journal",
              "Medical journal; BMJ Open is its open-access title",
            ],
            ["DPDP", "Digital Personal Data Protection Act, 2023", "India's privacy law"],
            [
              "AI / LLM",
              "Artificial Intelligence / Large Language Model",
              "The kind of AI behind Gemini",
            ],
            [
              "API",
              "Application Programming Interface",
              "How our app calls another company's service",
            ],
            [
              "STT / ASR",
              "Speech-to-Text / Automatic Speech Recognition",
              "Turning the doctor's voice into text",
            ],
            ["TTS", "Text-to-Speech", "ParchiFlow's spoken voice"],
            ["QR", "Quick Response code", "Square barcode printed on the parchi"],
            ["Indic", "Indian languages", "Hindi, Marathi, Tamil, Telugu and others"],
            ["DB / US", "Database / United States", ""],
          ]}
        />
      </Slide>
    </main>
  );
}
