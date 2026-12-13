import { detectCommand } from "@/lib/clinical";
import { detectLang } from "@/lib/clinical/lang-detect";
import type { LangCode } from "@/lib/clinical/types";
import { isTypedOrder, looksLikeRxLine } from "@/lib/workflow/reducer";
import type { Stage } from "@/lib/workflow/types";

/** Pure decisions for the live interpreter. */

export type InterpreterTurn = "doctor" | "patient";

/** The doctor's English question should be re-spoken in the patient's language. */
export function shouldInterpretDoctor(a: {
  text: string;
  patientLang: LangCode;
  stage: Stage;
}): boolean {
  const text = a.text.trim();
  if (a.stage !== "LISTENING") return false;
  if (a.patientLang === "en-IN") return false;
  if (text.split(/\s+/).filter(Boolean).length < 2) return false;
  if (detectCommand(text, { stage: a.stage }) !== null) return false;
  if (looksLikeRxLine(text, "en-IN")) return false;
  // A medicine named on its own ("Azithromycin 500") is an order for the parchi, not a question.
  if (isTypedOrder(text, "en-IN")) return false;
  // A doctor already speaking the patient's language (Hinglish, Marathi...) is not re-spoken.
  return detectLang(text).lang === "en-IN";
}

/** The patient's utterance gets an English sub-line. */
export function shouldTranslatePatient(a: { text: string; lang: LangCode }): boolean {
  return a.lang !== "en-IN" && a.text.trim().length > 0;
}

/** Next turn after a successful doctor interpretation. */
export function otherTurn(t: InterpreterTurn): InterpreterTurn {
  return t === "doctor" ? "patient" : "doctor";
}

export type AutoRoute = "patient" | "doctor-interpret" | "doctor-plain";

/** First-person English: the patient talking about themselves, never the doctor's question. */
const ENGLISH_SELF_REPORT = /(^|\s)(i have|i am|i'm|i've|i was|i took|it hurts|my)(\s|$)/;

/**
 * Auto mode (no hand-picked language): route a line by the language it was spoken in, not by turn.
 * A non-English line is the patient's. An English line is the doctor's; it is interpreted only once
 * the patient's language is known and the line is a plain question (not a command or Rx line).
 */
export function autoRoute(a: {
  text: string;
  lineLang: LangCode;
  patientLang: LangCode;
  langLocked: boolean;
  stage: Stage;
}): AutoRoute {
  if (a.lineLang !== "en-IN") return "patient";
  if (!a.langLocked || a.patientLang === "en-IN") return "doctor-plain";
  // A patient answering in English ("I have fever since 2 days") is not re-spoken to themselves.
  if (!a.text.includes("?") && ENGLISH_SELF_REPORT.test(a.text.toLowerCase()))
    return "doctor-plain";
  return shouldInterpretDoctor({ text: a.text, patientLang: a.patientLang, stage: a.stage })
    ? "doctor-interpret"
    : "doctor-plain";
}
