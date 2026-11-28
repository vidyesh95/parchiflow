import type { PatientInfo } from "@/lib/clinical/types";

type PresetPatch = Pick<PatientInfo, "age" | "sex" | "weightKg">;

interface Preset {
  id: string;
  label: string;
  patch: PresetPatch;
}

const PRESETS: Preset[] = [
  { id: "adult", label: "Adult 34M", patch: { age: 34, sex: "M", weightKg: 68 } },
  { id: "child", label: "Child 6F · 18 kg", patch: { age: 6, sex: "F", weightKg: 18 } },
  { id: "elderly", label: "Elderly 68M", patch: { age: 68, sex: "M", weightKg: 64 } },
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
                onClick={() => onSelect(p.patch)}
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
