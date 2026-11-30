interface NoiseGateSliderProps {
  value: number;
  onChange: (db: number) => void;
  min?: number;
  max?: number;
}

export const NOISE_GATE_DEFAULT_DB = -60;

export function NoiseGateSlider({ value, onChange, min = -70, max = -20 }: NoiseGateSliderProps) {
  return (
    <div className="flex items-center gap-3">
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
    </div>
  );
}
