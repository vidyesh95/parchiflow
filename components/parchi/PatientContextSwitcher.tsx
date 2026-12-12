import type { PatientInfo } from "@/lib/clinical/types";

/** Presets never touch `lang`: the patient's language is detected (or set manually) separately. */
export type PresetPatch = Pick<
  PatientInfo,
  "name" | "age" | "sex" | "weightKg" | "abhaId" | "phone"
>;

interface Preset {
  id: string;
  label: string;
  patch: Pick<PatientInfo, "name" | "age" | "sex" | "weightKg">;
}

// Obviously fake demo identifiers, used only when the patient has none yet.
const DUMMY_ABHA = "91-1234-5678-9012";
const DUMMY_PHONE = "+91 90000 00001";

const PRESETS: Preset[] = [
  {
    id: "adult",
    label: "Adult 34M",
    patch: { name: "Rahul Deshmukh", age: 34, sex: "M", weightKg: 68 },
  },
  {
    id: "child",
    label: "Child 6F · 18 kg",
    patch: { name: "Ananya Kulkarni", age: 6, sex: "F", weightKg: 18 },
  },
  {
    id: "toddler",
    label: "Toddler 1½ y · 11 kg",
    patch: { name: "Aarav Joshi", age: 1.5, sex: "M", weightKg: 11 },
  },
  {
    id: "elderly",
    label: "Elderly 68F",
    patch: { name: "Sunita Patil", age: 68, sex: "F", weightKg: 58 },
  },
];

interface PatientContextSwitcherProps {
  patient: PatientInfo;
  disabled?: boolean;
  onSelect: (patch: PresetPatch) => void;
}

export function PatientContextSwitcher({
  patient,
  disabled = false,
  onSelect,
}: PatientContextSwitcherProps) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
      <fieldset className="inline-flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <legend className="sr-only">Patient context</legend>
        <span aria-hidden className="text-xs font-semibold tracking-wider text-muted uppercase">
          Patient context
        </span>
        <div className="inline-flex flex-wrap rounded-full border border-line bg-paper p-0.5">
          {PRESETS.map((p) => {
            const active = patient.age === p.patch.age && patient.sex === p.patch.sex;
            return (
              <button
                key={p.id}
                type="button"
                aria-pressed={active}
                disabled={disabled}
                onClick={() =>
                  onSelect({
                    ...p.patch,
                    abhaId: patient.abhaId ?? DUMMY_ABHA,
                    phone: patient.phone ?? DUMMY_PHONE,
                  })
                }
                className={`rounded-full px-3 py-1 text-sm font-semibold whitespace-nowrap transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                  active ? "bg-teal-700 text-white" : "text-ink hover:bg-teal-50"
                }`}
              >
                {p.label}
              </button>
            );
          })}
        </div>
      </fieldset>
    </div>
  );
}
