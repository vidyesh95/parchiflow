import type { LangCode } from "@/lib/clinical/types";

interface LangBadgesProps {
  detectedLangs: LangCode[];
}

const LABEL: Record<LangCode, string> = {
  "en-IN": "Medical EN",
  "hi-IN": "Hindi",
  "mr-IN": "Marathi",
  "ta-IN": "Tamil",
  "gu-IN": "Gujarati",
  "te-IN": "Telugu",
  "kn-IN": "Kannada",
  "ml-IN": "Malayalam",
};

export function LangBadges({ detectedLangs }: LangBadgesProps) {
  if (detectedLangs.length === 0) {
    return <span className="text-xs text-muted">Languages: detecting…</span>;
  }
  return (
    <ul className="flex flex-wrap items-center gap-1.5" aria-label="Detected languages">
      {detectedLangs.map((l) => (
        <li
          key={l}
          className="rounded-md border border-teal-200 bg-teal-50 px-2 py-0.5 text-xs font-semibold text-teal-800"
        >
          {LABEL[l]}
        </li>
      ))}
    </ul>
  );
}
