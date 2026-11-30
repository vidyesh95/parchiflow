export type SimulatorId = "fever-hinglish" | "gastric-marathi" | "noisy-lasa";

interface SimulatorBarProps {
  runningId: SimulatorId | null;
  onRun: (id: SimulatorId) => void;
  onStop: () => void;
  speed: 1 | 2;
  onSpeedChange: (speed: 1 | 2) => void;
  ttsReadout: boolean;
  onTtsReadoutChange: (on: boolean) => void;
}

const CARDS: { id: SimulatorId; n: number; title: string; blurb: string }[] = [
  {
    id: "fever-hinglish",
    n: 1,
    title: "Hindi/Hinglish Fever Case",
    blurb: "Bukhar and body ache: nudges, dengue differential, full parchi.",
  },
  {
    id: "gastric-marathi",
    n: 2,
    title: "Marathi Gastric Case",
    blurb: "Marathi consult with regional instructions in मराठी.",
  },
  {
    id: "noisy-lasa",
    n: 3,
    title: "Noisy Clinic + Drug Ambiguity Test",
    blurb: "Noise gate drops chatter; a look-alike drug triggers a safety hold.",
  },
];

export function SimulatorBar({
  runningId,
  onRun,
  onStop,
  speed,
  onSpeedChange,
  ttsReadout,
  onTtsReadoutChange,
}: SimulatorBarProps) {
  return (
    <section
      aria-labelledby="sim-heading"
      className="flex flex-col gap-3 rounded-xl border border-line bg-surface p-3 xl:flex-row xl:items-center"
    >
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 xl:w-48 xl:shrink-0 xl:flex-col xl:items-start">
        <h2 id="sim-heading" className="text-base font-bold text-ink">
          Demo consults
        </h2>
        <fieldset className="inline-flex rounded-full border border-edge p-0.5">
          <legend className="sr-only">Simulator speed</legend>
          {([1, 2] as const).map((s) => (
            <button
              key={s}
              type="button"
              aria-pressed={speed === s}
              aria-label={`Simulator speed ${s}x`}
              onClick={() => onSpeedChange(s)}
              className={`rounded-full px-3 py-1 text-sm font-semibold ${
                speed === s ? "bg-teal-700 text-surface" : "text-ink hover:bg-teal-50"
              }`}
            >
              {s}x
            </button>
          ))}
        </fieldset>
        <label className="cursor-pointer gap-2 text-sm font-medium text-ink">
          <input
            type="checkbox"
            checked={ttsReadout}
            onChange={(e) => onTtsReadoutChange(e.target.checked)}
            className="size-5 shrink-0 accent-teal-700"
          />
          Read aloud (TTS)
        </label>
        {runningId ? (
          <button
            type="button"
            onClick={onStop}
            aria-label="Stop simulator"
            className="rounded-lg border border-danger-600 bg-danger-600 px-3 py-1.5 text-sm font-semibold text-surface hover:bg-danger-700"
          >
            Stop
          </button>
        ) : null}
      </div>

      <div className="grid min-w-0 flex-1 grid-cols-1 gap-2 sm:grid-cols-3">
        {CARDS.map((c) => {
          const running = runningId === c.id;
          return (
            <button
              key={c.id}
              type="button"
              onClick={() => onRun(c.id)}
              disabled={runningId !== null && !running}
              aria-pressed={running}
              aria-describedby={`sim-blurb-${c.id}`}
              className={`flex min-w-0 flex-col items-start gap-0.5 rounded-lg border-2 px-3 py-2 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                running
                  ? "border-teal-700 bg-teal-50"
                  : "border-edge bg-paper hover:border-teal-600 hover:bg-teal-50"
              }`}
            >
              <span className="flex items-center gap-2 text-xs font-bold tracking-wider text-teal-700 uppercase">
                <span
                  aria-hidden
                  className="grid size-5 place-items-center rounded-full bg-teal-700 text-xs text-surface"
                >
                  {c.n}
                </span>
                <span aria-hidden>{running ? "■" : "▶"}</span>
                {running ? "Running" : "Play"}
              </span>
              <span className="text-sm font-bold text-ink">{c.title}</span>
              <span id={`sim-blurb-${c.id}`} aria-hidden className="text-sm leading-snug text-muted">
                {c.blurb}
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
