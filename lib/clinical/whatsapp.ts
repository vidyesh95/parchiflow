import { instructionFor } from "./regional";
import type { LangCode } from "./types";
import type { WorkflowState } from "@/lib/workflow/types";

export interface WhatsAppContext {
  clinicName: string;
  doctorName: string;
  /** Family-explainer link (`${origin}/explain#...`); appended to the message when present. */
  explainUrl?: string;
  /** Doctor's Jan Aushadhi toggle; generic names are only shared when it is on (default on). */
  showGeneric?: boolean;
  /** Follow-up code (PFV1.…), the same one the paper's QR carries; appended when present. */
  followUpCode?: string;
}

const NEXT_VISIT_LINE: Record<LangCode, string> = {
  "en-IN": "At your next visit, show this message (or the paper) to the doctor. Follow-up code:",
  "hi-IN": "अगली बार आएँ तो यह मैसेज (या पर्ची) डॉक्टर को दिखाएँ।",
  "mr-IN": "पुढच्या भेटीत हा मेसेज (किंवा पर्ची) डॉक्टरांना दाखवा.",
  "ta-IN": "அடுத்த முறை வரும்போது இந்த செய்தியை (அல்லது சீட்டை) மருத்துவரிடம் காட்டவும்.",
  "gu-IN": "આગલી મુલાકાતે આ મેસેજ (અથવા પર્ચી) ડૉક્ટરને બતાવો.",
  "te-IN": "తదుపరి సారి వచ్చినప్పుడు ఈ మెసేజ్ (లేదా పర్చి) డాక్టర్‌కు చూపించండి.",
  "kn-IN": "ಮುಂದಿನ ಭೇಟಿಯಲ್ಲಿ ಈ ಸಂದೇಶವನ್ನು (ಅಥವಾ ಪರ್ಚಿಯನ್ನು) ವೈದ್ಯರಿಗೆ ತೋರಿಸಿ.",
  "ml-IN": "അടുത്ത തവണ വരുമ്പോൾ ഈ സന്ദേശം (അല്ലെങ്കിൽ പർച്ചി) ഡോക്ടറെ കാണിക്കുക.",
};

const FOLLOW_UP: Record<LangCode, string> = {
  "en-IN": "Follow up if fever persists for more than 3 days.",
  "hi-IN": "बुखार 3 दिन से ज़्यादा रहे तो दोबारा दिखाएँ।",
  "mr-IN": "ताप 3 दिवसांपेक्षा जास्त राहिल्यास पुन्हा दाखवा.",
  "ta-IN": "காய்ச்சல் 3 நாட்களுக்கு மேல் நீடித்தால் மீண்டும் வரவும்.",
  "gu-IN": "તાવ 3 દિવસથી વધુ રહે તો ફરી બતાવો.",
  "te-IN": "జ్వరం 3 రోజులకు మించి ఉంటే మళ్లీ చూపించండి.",
  "kn-IN": "ಜ್ವರ 3 ದಿನಕ್ಕಿಂತ ಹೆಚ್ಚು ಇದ್ದರೆ ಮತ್ತೆ ತೋರಿಸಿ.",
  "ml-IN": "പനി 3 ദിവസത്തിൽ കൂടുതൽ നീണ്ടുനിന്നാൽ വീണ്ടും കാണിക്കുക.",
};

/** Deterministic dd MMM yyyy in IST (null → "—"). Safe for SSR/hydration. */
export function formatConsultDate(ts: number | null): string {
  if (ts === null) return "—";
  return new Intl.DateTimeFormat("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Kolkata",
  }).format(new Date(ts));
}

export function parchiFileName(name: string): string {
  const slug = name
    .trim()
    .replace(/[^A-Za-z0-9]+/g, "_")
    .replace(/^_|_$/g, "");
  return `Parchi_${slug || "Patient"}.pdf`;
}

/** One message line in English plus (for non-English patients) the same line in their language. */
export interface WhatsAppRow {
  en: string;
  /** null for English-only (en-IN) patients and for the Advice block (already in the doctor's words); the card spans the row. */
  regional: string | null;
  /** Insert a blank line before this row (plain-text message / card spacing). */
  gapBefore?: boolean;
}

export interface WhatsAppLayout {
  lang: LangCode;
  /** False for en-IN patients: English only, no second column. */
  bilingual: boolean;
  header: string[];
  rows: WhatsAppRow[];
  footer: string[];
}

const EXPLAIN_LINE: Record<LangCode, string> = {
  "en-IN": "Medicine instructions for the family (tap to read or listen):",
  "hi-IN": "दवाइयों की जानकारी, परिवार के लिए (पढ़ें या सुनें):",
  "mr-IN": "औषधांची माहिती, कुटुंबासाठी (वाचा किंवा ऐका):",
  "ta-IN": "குடும்பத்திற்கான மருந்து வழிமுறைகள் (படிக்க அல்லது கேட்க):",
  "gu-IN": "પરિવાર માટે દવાઓની માહિતી (વાંચો અથવા સાંભળો):",
  "te-IN": "కుటుంబం కోసం మందుల సూచనలు (చదవండి లేదా వినండి):",
  "kn-IN": "ಕುಟುಂಬಕ್ಕಾಗಿ ಔಷಧಿ ಸೂಚನೆಗಳು (ಓದಿ ಅಥವಾ ಕೇಳಿ):",
  "ml-IN": "കുടുംബത്തിനുള്ള മരുന്ന് നിർദ്ദേശങ്ങൾ (വായിക്കുക അല്ലെങ്കിൽ കേൾക്കുക):",
};

const GREETING: Record<
  LangCode,
  { withMeds: (n: string) => string; plain: (n: string) => string }
> = {
  "en-IN": { withMeds: (n) => `Namaste ${n}, your medicines:`, plain: (n) => `Namaste ${n},` },
  "hi-IN": { withMeds: (n) => `नमस्ते ${n}, आपकी दवाइयाँ:`, plain: (n) => `नमस्ते ${n},` },
  "mr-IN": { withMeds: (n) => `नमस्कार ${n}, तुमची औषधे:`, plain: (n) => `नमस्कार ${n},` },
  "ta-IN": { withMeds: (n) => `வணக்கம் ${n}, உங்கள் மருந்துகள்:`, plain: (n) => `வணக்கம் ${n},` },
  "gu-IN": { withMeds: (n) => `નમસ્તે ${n}, તમારી દવાઓ:`, plain: (n) => `નમસ્તે ${n},` },
  "te-IN": { withMeds: (n) => `నమస్కారం ${n}, మీ మందులు:`, plain: (n) => `నమస్కారం ${n},` },
  "kn-IN": { withMeds: (n) => `ನಮಸ್ಕಾರ ${n}, ನಿಮ್ಮ ಔಷಧಿಗಳು:`, plain: (n) => `ನಮಸ್ಕಾರ ${n},` },
  "ml-IN": { withMeds: (n) => `നമസ്കാരം ${n}, നിങ്ങളുടെ മരുന്നുകൾ:`, plain: (n) => `നമസ്കാരം ${n},` },
};

/** Patient-language labels. Clinical values (diagnosis, test names) stay English in both columns. */
// "below", not "attached": a wa.me link can only carry text, so nothing is attached.
const LABELS: Record<LangCode, { below: string; diagnosis: string; tests: string }> = {
  "en-IN": {
    below: "Your prescription (parchi) is below.",
    diagnosis: "Diagnosis",
    tests: "Tests advised",
  },
  "hi-IN": { below: "आपकी पर्ची नीचे लिखी है।", diagnosis: "निदान", tests: "जाँच करवाएँ" },
  "mr-IN": { below: "तुमची चिठ्ठी (पर्ची) खाली दिली आहे.", diagnosis: "निदान", tests: "तपासण्या करा" },
  "ta-IN": { below: "உங்கள் மருந்துச் சீட்டு கீழே உள்ளது.", diagnosis: "நோய் கண்டறிதல்", tests: "பரிசோதனைகள்" },
  "gu-IN": { below: "તમારી ચિઠ્ઠી (પર્ચી) નીચે આપેલી છે.", diagnosis: "નિદાન", tests: "તપાસ કરાવો" },
  "te-IN": {
    below: "మీ ప్రిస్క్రిప్షన్ (పర్చి) కింద ఉంది.",
    diagnosis: "రోగ నిర్ధారణ",
    tests: "చేయించుకోవాల్సిన పరీక్షలు",
  },
  "kn-IN": { below: "ನಿಮ್ಮ ಚೀಟಿ (ಪರ್ಚಿ) ಕೆಳಗೆ ಇದೆ.", diagnosis: "ರೋಗನಿರ್ಣಯ", tests: "ಮಾಡಿಸಬೇಕಾದ ಪರೀಕ್ಷೆಗಳು" },
  "ml-IN": {
    below: "നിങ്ങളുടെ കുറിപ്പടി (പർച്ചി) താഴെ നൽകിയിരിക്കുന്നു.",
    diagnosis: "രോഗനിർണയം",
    tests: "ചെയ്യേണ്ട പരിശോധനകൾ",
  },
};

/** Paired English | patient-language lines. Clinical content (names, diagnosis, tests) stays English. */
export function buildWhatsAppLayout(state: WorkflowState, ctx: WhatsAppContext): WhatsAppLayout {
  const { patient, rows, labs, advice, diagnosis, symptoms } = state;
  const lang = patient.lang;
  const regional = lang !== "en-IN";
  const out: WhatsAppRow[] = [];

  const hasMeds = rows.length > 0;
  const g = GREETING[lang] ?? GREETING["en-IN"];
  out.push({
    en: (hasMeds ? GREETING["en-IN"].withMeds : GREETING["en-IN"].plain)(patient.name),
    regional: regional ? (hasMeds ? g.withMeds : g.plain)(patient.name) : null,
    gapBefore: true,
  });
  const en = LABELS["en-IN"];
  const loc = LABELS[lang] ?? en;
  out.push({ en: en.below, regional: regional ? loc.below : null });
  if (diagnosis) {
    out.push({
      en: `*${en.diagnosis}:* ${diagnosis}`,
      regional: regional ? `*${loc.diagnosis}:* ${diagnosis}` : null,
    });
  }

  rows.forEach((row, i) => {
    // The generic name goes on both lines, in English like the diagnosis and tests: the
    // patient-language line is the one the family shows at the Jan Aushadhi Kendra.
    const generic =
      row.generic && ctx.showGeneric !== false ? ` _(Jan Aushadhi: ${row.generic})_` : "";
    out.push({
      en: `${i + 1}. *${instructionFor(row, "en-IN").text}*${generic}`,
      regional: regional ? `${i + 1}. ${instructionFor(row, lang).text}${generic}` : null,
      gapBefore: i === 0,
    });
  });

  if (labs.length > 0) {
    const tests = labs.map((l) => l.name).join(", ");
    out.push({
      en: `*${en.tests}:* ${tests}`,
      regional: regional ? `*${loc.tests}:* ${tests}` : null,
      gapBefore: true,
    });
  }

  if (advice.length > 0) {
    // Advice is as the doctor spoke it (patient's language); the English gloss follows when it differs.
    out.push({ en: "*Advice:*", regional: null, gapBefore: true });
    for (const a of advice) {
      const gloss = a.en && a.en.trim().toLowerCase() !== a.text.trim().toLowerCase() ? a.en : null;
      out.push({ en: `- ${a.text}${gloss ? ` — ${gloss}` : ""}`, regional: null });
    }
  }

  if (symptoms.some((s) => s.key === "fever" && !s.negated)) {
    out.push({
      en: FOLLOW_UP["en-IN"],
      regional: regional ? FOLLOW_UP[lang] : null,
      gapBefore: true,
    });
  }

  if (ctx.explainUrl && hasMeds) {
    out.push({
      en: `${EXPLAIN_LINE["en-IN"]}\n${ctx.explainUrl}`,
      regional: regional ? EXPLAIN_LINE[lang] : null,
      gapBefore: true,
    });
  }

  if (ctx.followUpCode) {
    out.push({
      en: `${NEXT_VISIT_LINE["en-IN"]}\n${ctx.followUpCode}`,
      regional: regional ? NEXT_VISIT_LINE[lang] : null,
      gapBefore: true,
    });
  }

  return {
    lang,
    bilingual: regional,
    header: [
      `*${ctx.clinicName}*`,
      `${ctx.doctorName} · ${formatConsultDate(state.committedAt ?? state.consultStartedAt)}`,
    ],
    rows: out,
    footer: ["_Generated via ParchiFlow_"],
  };
}

/** Plain-text WhatsApp message: each English line is followed by its patient-language line. */
export function buildWhatsAppMessage(state: WorkflowState, ctx: WhatsAppContext): string {
  const layout = buildWhatsAppLayout(state, ctx);
  const lines: string[] = [...layout.header];
  for (const r of layout.rows) {
    if (r.gapBefore) lines.push("");
    lines.push(r.en);
    if (r.regional) lines.push(`   ${r.regional}`);
  }
  lines.push("", ...layout.footer);
  return lines.join("\n");
}

export function waMeUrl(phone: string | null, text: string): string {
  const digits = (phone ?? "").replace(/\D/g, "");
  // 10-digit Indian mobile numbers get the country code.
  const full = digits.length === 10 ? `91${digits}` : digits;
  return `https://wa.me/${full}?text=${encodeURIComponent(text)}`;
}
