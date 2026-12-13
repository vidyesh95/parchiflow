import { NATIVE } from "@/components/parchi/LangToggle";
import type { InterpreterBusy } from "@/hooks/useLiveInterpreter";
import type { LangCode } from "@/lib/clinical/types";

interface InterpreterStatusProps {
  enabled: boolean;
  onEnabledChange: (on: boolean) => void;
  patientLang: LangCode;
  /** The patient's language has been heard (or picked), so it is known. */
  langKnown: boolean;
  busy: InterpreterBusy;
}

function Native({ lang }: { lang: LangCode }) {
  const deva = lang === "hi-IN" || lang === "mr-IN";
  return (
    <span lang={lang.slice(0, 2)} className={deva ? "font-deva" : undefined}>
      {NATIVE[lang]}
    </span>
  );
}

/** One on/off switch for the interpreter plus a plain status line. No language picker: it listens. */
export function InterpreterStatus({
  enabled,
  onEnabledChange,
  patientLang,
  langKnown,
  busy,
}: InterpreterStatusProps) {
  const english = patientLang === "en-IN";
  let line: React.ReactNode = null;
  if (enabled) {
    if (busy === "translating") line = "Translating…";
    else if (busy === "speaking") line = "Speaking…";
    else if (!langKnown) line = "Listens for the patient's language";
    else if (english) line = "Patient speaks English, nothing to translate";
    else
      line = (
        <>
          Patient speaks: <Native lang={patientLang} /> ⇄ English
        </>
      );
  }
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
      <button
        type="button"
        role="switch"
        aria-checked={enabled}
        aria-label="Interpreter"
        onClick={() => onEnabledChange(!enabled)}
        className="flex min-h-11 items-center gap-2 text-base font-semibold text-ink"
      >
        <span
          aria-hidden="true"
          className={`relative inline-block h-6 w-11 rounded-full transition-colors ${enabled ? "bg-teal-700" : "bg-line"}`}
        >
          <span
            className={`absolute top-0.5 left-0.5 size-5 rounded-full bg-white shadow transition-transform ${enabled ? "translate-x-5" : ""}`}
          />
        </span>
        Interpreter
      </button>
      {line ? (
        <p aria-live="polite" className="text-base text-muted">
          {line}
        </p>
      ) : null}
    </div>
  );
}
