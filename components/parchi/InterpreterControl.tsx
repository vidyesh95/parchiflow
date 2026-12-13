import type { LangCode } from "@/lib/clinical/types";
import type { InterpreterTurn } from "@/lib/interpreter/policy";
import type { InterpreterBusy } from "@/hooks/useLiveInterpreter";
import { NATIVE } from "./LangToggle";

interface InterpreterControlProps {
  enabled: boolean;
  onEnabledChange: (on: boolean) => void;
  patientLang: LangCode;
  /** The doctor picked a non-English patient language by hand (the interpreter only works then). */
  langPicked: boolean;
  /** Interpreter is routing mic/typed input right now (enabled, non-English patient, conversation stage). */
  active: boolean;
  turn: InterpreterTurn;
  onTurnChange: (t: InterpreterTurn) => void;
  busy: InterpreterBusy;
}

const SEG = "px-3 py-1.5 text-sm font-semibold transition-colors";

/** Live interpreter (on by default; acts once a non-English patient language is picked): switch + Doctor / Patient turn toggle (hotkey T). */
export function InterpreterControl({
  enabled,
  onEnabledChange,
  patientLang,
  langPicked,
  active,
  turn,
  onTurnChange,
  busy,
}: InterpreterControlProps) {
  const deva = patientLang === "hi-IN" || patientLang === "mr-IN";

  return (
    <div className="flex flex-wrap items-center gap-3">
      <button
        type="button"
        role="switch"
        aria-checked={enabled}
        aria-label="Interpreter"
        title="Live interpreter: the doctor speaks English, the patient their own language"
        onClick={() => onEnabledChange(!enabled)}
        className="flex items-center gap-2 text-sm font-medium text-ink disabled:cursor-not-allowed disabled:opacity-50"
      >
        <span
          aria-hidden="true"
          className={`relative inline-block h-5 w-9 rounded-full transition-colors ${enabled ? "bg-teal-700" : "bg-line"}`}
        >
          <span
            className={`absolute top-0.5 left-0.5 size-4 rounded-full bg-white shadow transition-transform ${enabled ? "translate-x-4" : ""}`}
          />
        </span>
        Interpreter
      </button>
      {enabled && active ? (
        <div className="flex items-center gap-2">
          <fieldset className="inline-flex overflow-hidden rounded-lg border border-line bg-surface">
            <legend className="sr-only">Whose turn</legend>
            <button
              type="button"
              aria-pressed={turn === "doctor"}
              onClick={() => onTurnChange("doctor")}
              className={`${SEG} ${turn === "doctor" ? "bg-teal-700 text-white" : "text-ink hover:bg-teal-50"}`}
            >
              Doctor · English
            </button>
            <button
              type="button"
              aria-pressed={turn === "patient"}
              onClick={() => onTurnChange("patient")}
              className={`${SEG} border-l border-line ${turn === "patient" ? "bg-teal-700 text-white" : "text-ink hover:bg-teal-50"}`}
            >
              Patient ·{" "}
              <span lang={patientLang.slice(0, 2)} className={deva ? "font-deva" : undefined}>
                {NATIVE[patientLang]}
              </span>
            </button>
          </fieldset>
          <kbd
            className="rounded border border-line bg-paper px-1.5 py-0.5 text-xs font-semibold text-muted"
            title="Press T to switch turn"
          >
            T
          </kbd>
          <span aria-live="polite" className="min-w-[9rem] text-xs text-muted">
            {busy === "translating"
              ? "Translating…"
              : busy === "speaking"
                ? "Interpreter speaking…"
                : ""}
          </span>
        </div>
      ) : enabled && !langPicked ? (
        <span className="text-xs text-muted">Pick the patient&rsquo;s language to start</span>
      ) : null}
    </div>
  );
}
