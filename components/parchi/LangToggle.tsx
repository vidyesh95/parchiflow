import type { LangCode } from "@/lib/clinical/types";

interface LangToggleProps {
  value: LangCode;
  onChange: (lang: LangCode) => void;
}

const OPTIONS: { code: LangCode; label: string; deva: boolean }[] = [
  { code: "en-IN", label: "Hinglish", deva: false },
  { code: "hi-IN", label: "हिंदी", deva: true },
  { code: "mr-IN", label: "मराठी", deva: true },
];

export function LangToggle({ value, onChange }: LangToggleProps) {
  return (
    <fieldset className="inline-flex rounded-full border border-line bg-surface p-1">
      <legend className="sr-only">Recognition language</legend>
      {OPTIONS.map((o) => {
        const selected = o.code === value;
        return (
          <button
            key={o.code}
            type="button"
            aria-pressed={selected}
            aria-label={`Language: ${o.label}`}
            onClick={() => onChange(o.code)}
            className={`rounded-full px-4 py-1.5 text-sm font-semibold transition-colors ${o.deva ? "font-deva" : ""} ${
              selected ? "bg-teal-700 text-white" : "text-ink hover:bg-teal-50"
            }`}
          >
            {o.label}
          </button>
        );
      })}
    </fieldset>
  );
}
