import { instructionFor } from "./regional";
import type { LangCode } from "./types";
import type { WorkflowState } from "@/lib/workflow/types";

export interface WhatsAppContext {
  clinicName: string;
  doctorName: string;
}

const FOLLOW_UP: Record<LangCode, string> = {
  "en-IN": "Follow up if fever persists for more than 3 days.",
  "hi-IN": "बुखार 3 दिन से ज़्यादा रहे तो दोबारा दिखाएँ।",
  "mr-IN": "ताप 3 दिवसांपेक्षा जास्त राहिल्यास पुन्हा दाखवा.",
  "ta-IN": "காய்ச்சல் 3 நாட்களுக்கு மேல் நீடித்தால் மீண்டும் வரவும்.",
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
  const slug = name.trim().replace(/[^A-Za-z0-9]+/g, "_").replace(/^_|_$/g, "");
  return `Parchi_${slug || "Patient"}.pdf`;
}

export function buildWhatsAppMessage(state: WorkflowState, ctx: WhatsAppContext): string {
  const { patient, rows, labs, diagnosis, symptoms } = state;
  const lang = patient.lang;
  const regional = lang !== "en-IN";
  const lines: string[] = [];

  lines.push(`*${ctx.clinicName}*`);
  lines.push(`${ctx.doctorName} · ${formatConsultDate(state.committedAt ?? state.consultStartedAt)}`);
  lines.push("");
  lines.push(`Namaste ${patient.name},`);
  lines.push("Your prescription (parchi) is attached.");
  if (diagnosis) lines.push(`*Diagnosis:* ${diagnosis}`);

  if (rows.length > 0) {
    lines.push("");
    lines.push("*Medicines*");
    rows.forEach((row, i) => {
      const generic = row.generic ? ` _(Jan Aushadhi: ${row.generic})_` : "";
      lines.push(`${i + 1}. *${instructionFor(row, "en-IN").text}*${generic}`);
      if (regional) lines.push(`   ${instructionFor(row, lang).text}`);
    });
  }

  if (labs.length > 0) {
    lines.push("");
    lines.push(`*Tests advised:* ${labs.map((l) => l.name).join(", ")}`);
  }

  const hasFever = symptoms.some((s) => s.key === "fever" && !s.negated);
  if (hasFever) {
    lines.push("");
    lines.push(FOLLOW_UP["en-IN"]);
    if (regional) lines.push(FOLLOW_UP[lang]);
  }

  lines.push("");
  lines.push("_Generated via ParchiFlow_");
  return lines.join("\n");
}

export function waMeUrl(phone: string | null, text: string): string {
  const digits = (phone ?? "").replace(/\D/g, "");
  // 10-digit Indian mobile numbers get the country code.
  const full = digits.length === 10 ? `91${digits}` : digits;
  return `https://wa.me/${full}?text=${encodeURIComponent(text)}`;
}
