interface NoiseGateSliderProps {
  value: number;
  onChange: (db: number) => void;
  min?: number;
  max?: number;
}

export const NOISE_GATE_DEFAULT_DB = -60;
/** Venue presets: a quiet clinic vs a noisy stage / PA. */
export const NOISE_GATE_CLINIC_DB = -60;
export const NOISE_GATE_STAGE_DB = -45;

const PRESETS = [
  { label: "Clinic", db: NOISE_GATE_CLINIC_DB },
  { label: "Stage", db: NOISE_GATE_STAGE_DB },
] as const;

export function NoiseGateSlider({ value, onChange, min = -70, max = -20 }: NoiseGateSliderProps) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
      <label htmlFor="noise-gate" className="text-sm font-semibold whitespace-nowrap text-ink">
        Noise gate
      </label>
      <input
        id="noise-gate"
        type="range"
        min={min}
        max={max}
        step={1}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        aria-label="Noise gate threshold in decibels"
        aria-valuetext={`${value} dB`}
        className="h-2 w-36 cursor-pointer accent-teal-700"
      />
      <span className="w-14 text-sm font-semibold text-ink tabular-nums">{value} dB</span>
      {/* oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- <fieldset> adds a default border and padding; keep the div to preserve the look */}
      <div className="flex items-center gap-1" role="group" aria-label="Venue presets">
        {PRESETS.map((p) => (
          <button
            key={p.label}
            type="button"
            onClick={() => onChange(p.db)}
            aria-pressed={value === p.db}
            title={`Set noise gate to ${p.db} dB`}
            className={`rounded-md border px-2 py-0.5 text-xs font-semibold ${
              value === p.db
                ? "border-teal-700 bg-teal-700 text-white"
                : "border-teal-700/40 text-teal-800 hover:bg-teal-50"
            }`}
          >
            {p.label}
          </button>
        ))}
      </div>
    </div>
  );
}
