interface NoiseGateSliderProps {
  value: number;
  onChange: (db: number) => void;
  min?: number;
  max?: number;
}

export const NOISE_GATE_DEFAULT_DB = -45;

export function NoiseGateSlider({ value, onChange, min = -70, max = -20 }: NoiseGateSliderProps) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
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
        className="min-w-0 flex-1 basis-32 cursor-pointer accent-teal-700"
      />
      <span className="w-16 text-sm font-semibold text-ink tabular-nums">{value} dB</span>
    </div>
  );
}
