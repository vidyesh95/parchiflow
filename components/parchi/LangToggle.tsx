import type { LangCode } from "@/lib/clinical/types";
import type { PatientLangSource } from "@/lib/workflow/types";

interface LangToggleProps {
  source: PatientLangSource;
  /** Patient's current language (detected when source is "auto" and locked). */
  lang: LangCode;
  /** In auto mode: has a non-English language been detected yet? */
  locked: boolean;
  onChange: (mode: "auto" | LangCode) => void;
}

const NATIVE: Record<LangCode, string> = {
  "en-IN": "English",
  "hi-IN": "हिंदी",
  "mr-IN": "मराठी",
  "ta-IN": "தமிழ்",
};

const OPTIONS: { value: "auto" | LangCode; label: string; deva: boolean }[] = [
  { value: "auto", label: "Auto", deva: false },
  { value: "en-IN", label: "Hinglish", deva: false },
  { value: "hi-IN", label: "हिंदी", deva: true },
  { value: "mr-IN", label: "मराठी", deva: true },
];

/** Compact "Auto · detected: मराठी" pill with a small manual override. */
export function LangToggle({ source, lang, locked, onChange }: LangToggleProps) {
  const auto = source === "auto";
  const selectValue: "auto" | LangCode = auto ? "auto" : lang;

  return (
    <div className="inline-flex items-center gap-2 rounded-full border border-line bg-surface py-1 pr-1 pl-4">
      <span aria-live="polite" className="text-sm font-semibold text-ink">
        <span className="text-teal-800">{auto ? "Auto" : "Manual"}</span>
        <span aria-hidden="true"> · </span>
        <span className="sr-only">, </span>
        {auto && !locked ? (
          <span className="font-normal text-muted">listening…</span>
        ) : (
          <>
            {auto && <span className="font-normal text-muted">detected: </span>}
            <span lang={lang.slice(0, 2)} className="font-deva">
              {NATIVE[lang]}
            </span>
          </>
        )}
      </span>
      <label className="sr-only" htmlFor="lang-override">
        Language override
      </label>
      <select
        id="lang-override"
        value={selectValue}
        onChange={(e) => onChange(e.target.value as "auto" | LangCode)}
        className="rounded-full border border-line bg-paper px-2 py-1 text-xs font-semibold text-ink hover:bg-teal-50"
      >
        {OPTIONS.map((o) => (
          <option key={o.value} value={o.value} className={o.deva ? "font-deva" : ""}>
            {o.label}
          </option>
        ))}
      </select>
    </div>
  );
}
