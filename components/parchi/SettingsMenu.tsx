import { NoiseGateSlider } from "./NoiseGateSlider";

interface SettingsMenuProps {
  noiseGateDb: number;
  onNoiseGateChange: (db: number) => void;
  muted: boolean;
  onMutedChange: (on: boolean) => void;
  autoPrint: boolean;
  onAutoPrintChange: (on: boolean) => void;
}

function Toggle({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (on: boolean) => void;
  label: string;
}) {
  return (
    <label className="cursor-pointer gap-3 text-sm font-medium text-ink">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="size-5 shrink-0 accent-teal-700"
      />
      {label}
    </label>
  );
}

/** Rarely-changed controls, behind a native popover (Esc and click-outside close it). */
export function SettingsMenu({
  noiseGateDb,
  onNoiseGateChange,
  muted,
  onMutedChange,
  autoPrint,
  onAutoPrintChange,
}: SettingsMenuProps) {
  return (
    <>
      <button
        type="button"
        popoverTarget="settings-popover"
        className="settings-trigger inline-flex items-center gap-2 rounded-lg border border-edge bg-surface px-3 py-2 text-sm font-semibold text-ink hover:bg-teal-50"
      >
        <svg
          viewBox="0 0 24 24"
          className="size-5"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          aria-hidden
        >
          <path d="M4 7h10M18 7h2M4 17h2M10 17h10" />
          <circle cx="16" cy="7" r="2" />
          <circle cx="8" cy="17" r="2" />
        </svg>
        Settings
      </button>
      <div
        id="settings-popover"
        popover="auto"
        aria-label="Settings"
        className="settings-popover w-[min(22rem,calc(100vw-2rem))] rounded-xl border border-edge bg-surface p-4 text-ink shadow-lg"
      >
        <fieldset className="flex flex-col gap-3">
          <legend className="mb-1 text-sm font-bold">Voice settings</legend>
          <NoiseGateSlider value={noiseGateDb} onChange={onNoiseGateChange} />
          <Toggle checked={muted} onChange={onMutedChange} label="Mute voice prompts" />
          <Toggle checked={autoPrint} onChange={onAutoPrintChange} label="Auto-print on commit" />
        </fieldset>
      </div>
    </>
  );
}
