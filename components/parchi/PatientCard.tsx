import type { LangCode, PatientInfo } from "@/lib/clinical/types";

const LANG_NAME: Record<LangCode, string> = {
  "en-IN": "English",
  "hi-IN": "हिंदी",
  "mr-IN": "मराठी",
  "ta-IN": "தமிழ்",
};
const SEX: Record<NonNullable<PatientInfo["sex"]>, string> = { M: "Male", F: "Female", O: "Other" };

export function PatientCard({ patient }: { patient: PatientInfo }) {
  const demo = [
    patient.age !== null ? `${patient.age} yrs` : null,
    patient.sex ? SEX[patient.sex] : null,
    patient.weightKg ? `${patient.weightKg} kg` : null,
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 rounded-xl border border-line bg-paper px-4 py-3">
      <div className="min-w-0">
        <p className="text-xl font-bold text-ink">{patient.name}</p>
        <p className="text-sm text-muted">{demo || "Age / sex not recorded"}</p>
      </div>
      <dl className="flex flex-wrap gap-x-6 gap-y-1 text-sm">
        <div>
          <dt className="text-[10px] font-semibold tracking-wider text-muted uppercase">ABHA ID</dt>
          <dd className="font-semibold text-ink tabular-nums">{patient.abhaId ?? "—"}</dd>
        </div>
        <div>
          <dt className="text-[10px] font-semibold tracking-wider text-muted uppercase">
            Language
          </dt>
          <dd lang={patient.lang.slice(0, 2)} className="font-deva font-semibold text-ink">
            {LANG_NAME[patient.lang]}
          </dd>
        </div>
      </dl>
    </div>
  );
}
