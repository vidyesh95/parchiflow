import type { ReactNode } from "react";
import "./deck-print.css";

export const metadata = { title: "ParchiFlow — Pitch Deck" };

const TOTAL = 14;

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

export default function DeckPage() {
  return (
    <main className="deck">
      {/* 1. Title */}
      <section className="slide title-slide" aria-label="Slide 1">
        <p className="kicker">Track: Voice-first tools for India (Wispr HackOS)</p>
        <h1>ParchiFlow</h1>
        <p className="tagline">&ldquo;Speak the consult. Skip the typing.&rdquo;</p>
        <p className="lede">
          A voice-first clinical copilot and smart prescription engine for Indian OPDs. Hindi,
          Marathi, Kannada, Tamil, Telugu, Gujarati, Malayalam, English and Hinglish in, a
          safety-checked parchi out.
        </p>
        <p className="lede">Vidyesh Churi</p>
        <p className="lede">Live: parchiflow.vercel.app · Code: github.com/vidyesh95/parchiflow</p>
        <div className="footer">
          <span>Hackathon prototype. Not for clinical use.</span>
          <span>ParchiFlow · 1/{TOTAL}</span>
        </div>
      </section>

      {/* 2. Problem */}
      <Slide
        n={2}
        kicker="The problem"
        title="About 2 minutes per patient. 60–100+ a day in busy clinics."
      >
        <ul>
          <li>
            <strong>Two bad choices:</strong> a slow EMR that breaks eye contact, or an illegible
            handwritten parchi.
          </li>
          <li>
            <strong>Skipped history:</strong> no time to type it, so it is never recorded.
          </li>
          <li>
            <strong>Dispensing errors</strong> from unreadable handwriting; patients lose the paper
            slip.
          </li>
          <li>
            <strong>Zero ABDM history:</strong> nothing reaches the patient&rsquo;s health record.
          </li>
          <li>
            <strong>Multilingual code-switching:</strong> Hindi / Marathi / Hinglish speech plus
            shorthand such as OD, BD, TDS breaks generic dictation tools.
          </li>
        </ul>
        <p className="note">
          Average consultation in India ≈ 2 minutes (Irving et al., BMJ Open 2017). Daily load: what
          busy OPD clinics report; no national figure.
        </p>
      </Slide>

      {/* 3. Solution */}
      <Slide n={3} kicker="The solution" title="One voice flow, three stages. Zero keystrokes.">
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

      {/* 4. Demo */}
      <Slide n={4} kicker="Live demo" title="What judges can try, no API key needed">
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

      {/* 5. Safety */}
      <Slide
        n={5}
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

      {/* 6. Architecture */}
      <Slide n={6} kicker="How it works" title="Architecture: local first, LLM optional">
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

      {/* 7. Jan Aushadhi */}
      <Slide
        n={7}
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

      {/* 8. Market */}
      <Slide n={8} kicker="Market (bottom-up, estimates)" title="₹60–90 Cr ARR from 50K clinics">
        <table>
          <thead>
            <tr>
              <th style={{ width: "16%" }}>Layer</th>
              <th style={{ width: "46%" }}>Definition</th>
              <th>Size (estimate)</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>TAM</td>
              <td>Registered allopathic doctors in India</td>
              <td>~1.3M doctors</td>
            </tr>
            <tr>
              <td>SAM</td>
              <td>High-volume private OPD clinics</td>
              <td>~450K clinics</td>
            </tr>
            <tr>
              <td>SOM</td>
              <td>Tier-1/2 clinics at ₹999–1,499 per month SaaS</td>
              <td>50K clinics ≈ ₹60–90 Cr ARR</td>
            </tr>
          </tbody>
        </table>
        <p className="note">
          All figures are our own estimates for pitch purposes, not audited market data. 50K ×
          ₹999–1,499 × 12 months.
        </p>
      </Slide>

      {/* 9. Competition */}
      <Slide
        n={9}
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
        <ul style={{ fontSize: 17, gap: 4, marginTop: 12 }}>
          <li>
            <strong>Moat:</strong> a safety layer tuned to how Indian OPDs speak (misheard brands,
            Hinglish dosing, 1-0-1, look-alikes), regression-tested on every release; doctor trust
            from a gate that asks and logs every override; low-cost channels (IMA, pharma reps,
            compounders).
          </li>
          <li>
            <strong>Honest view:</strong> incumbents could copy the gate. Our bet is to be the
            safety layer, for solo clinics directly and for EMRs as an API.
          </li>
        </ul>
        <p className="note" style={{ fontSize: 13 }}>
          Public sources checked 12 Dec 2026. &ldquo;Not found / not described&rdquo; means no
          public claim we could find, not proof of absence.
        </p>
      </Slide>

      {/* 10. Dependencies */}
      <Slide
        n={10}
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

      {/* 11. Risks */}
      <Slide
        n={11}
        kicker="Risks and challenges"
        title="What could go wrong, and what we do about it"
      >
        <table className="compact" style={{ fontSize: 17.5 }}>
          <thead>
            <tr>
              <th style={{ width: "21%" }}>Risk</th>
              <th style={{ width: "49%" }}>How we handle it</th>
              <th>Where it stands</th>
            </tr>
          </thead>
          <tbody>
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
                Deterministic rules, doctor decides, every override logged in a tamper-evident
                record; 37-case regression gate
              </td>
              <td>Rules cite ICMR, NVBDCP, drug labels; clinician sign-off next</td>
            </tr>
            <tr>
              <td>Incumbents add the same (Eka, HealthPlix)</td>
              <td>
                Focus on solo high-volume clinics with a free tier; offer the gate to EMRs as an API
              </td>
              <td>Pilot tests conversion</td>
            </tr>
            <tr>
              <td>Doctors don&rsquo;t change habits</td>
              <td>
                Zero keystrokes, same printed parchi, compounder-led onboarding in under a day
              </td>
              <td>Pilot KPI: ≥70% consults with zero typing</td>
            </tr>
            <tr>
              <td>Regulation and privacy (DPDP, software as a medical device)</td>
              <td>Decision support only, no efficacy claims, no audio stored, records on device</td>
              <td>Consent step in the pilot build; regulatory advice before claims</td>
            </tr>
            <tr>
              <td>Drug coverage (55 drugs, 26 rules)</td>
              <td>
                Unknown drugs are flagged, never guessed; a new drug or rule is data plus a test
              </td>
              <td>OPD core covered; grow with pilot data</td>
            </tr>
          </tbody>
        </table>
      </Slide>

      {/* 12. GTM */}
      <Slide n={12} kicker="Go-to-market" title="Land through trusted channels">
        <ul>
          <li>
            <strong>IMA chapters and clinic associations:</strong> demos at CME events and chapter
            meetings.
          </li>
          <li>
            <strong>Pharma medical reps and diagnostic labs</strong> as distribution channels.
          </li>
          <li>
            <strong>Compounder-assisted onboarding:</strong> the clinic&rsquo;s own staff set up the
            doctor in under a day.
          </li>
          <li>
            <strong>Freemium:</strong> ₹0 for up to 30 consults a day, paid ₹999–1,499 per month
            above that.
          </li>
        </ul>
      </Slide>

      {/* 13. KPIs */}
      <Slide n={13} kicker="90-day pilot" title="How we will prove it: 100 clinics, 7 KPIs">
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

      {/* 14. Roadmap */}
      <Slide n={14} kicker="Roadmap" title="Round 3: from prototype to a Pune pilot">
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
            <strong>Live clinic pilot in Pune.</strong>
          </li>
        </ul>
        <p className="note" style={{ marginTop: 12 }}>
          Vidyesh Churi · Live: parchiflow.vercel.app · Code: github.com/vidyesh95/parchiflow
          <br />
          Prototype for a hackathon. Not for clinical use.
        </p>
      </Slide>
    </main>
  );
}
