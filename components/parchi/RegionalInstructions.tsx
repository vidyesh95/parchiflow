import type { LangCode, RegionalInstruction } from "@/lib/clinical/types";
import { EmptyState, Section } from "./Section";

interface RegionalInstructionsProps {
  rows: RegionalInstruction[];
  /** Same rows in English, shown beneath each localized line. */
  english: RegionalInstruction[];
  lang: LangCode;
}

const LANG_LABEL: Record<LangCode, string> = {
  "en-IN": "English",
  "hi-IN": "हिंदी",
  "mr-IN": "मराठी",
  "ta-IN": "தமிழ்",
  "gu-IN": "ગુજરાતી",
  "te-IN": "తెలుగు",
  "kn-IN": "ಕನ್ನಡ",
  "ml-IN": "മലയാളം",
};

export function RegionalInstructions({ rows, english, lang }: RegionalInstructionsProps) {
  const showEnglish = lang !== "en-IN";
  return (
    <Section
      title="Patient instructions"
      aside={
        <span className="font-deva text-sm font-semibold text-teal-700">{LANG_LABEL[lang]}</span>
      }
    >
      {rows.length === 0 ? (
        <EmptyState>Dosage instructions in the patient&rsquo;s language appear here.</EmptyState>
      ) : (
        <ol className="space-y-3">
          {rows.map((r, i) => (
            <li key={r.rowId} className="border-l-4 border-teal-500 pl-3">
              <p
                lang={r.lang.slice(0, 2)}
                className="font-deva text-xl leading-snug font-semibold text-ink"
              >
                {r.text}
              </p>
              {showEnglish && english[i] ? (
                <p lang="en" className="mt-0.5 text-sm text-muted">
                  {english[i].text}
                </p>
              ) : null}
            </li>
          ))}
        </ol>
      )}
    </Section>
  );
}
