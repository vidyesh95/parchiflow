import { useState } from "react";
import { SCENARIOS, type Scenario } from "@/data/scenarios";

export type SimulatorId = Scenario["id"];

interface SimulatorBarProps {
  runningId: SimulatorId | null;
  onRun: (id: SimulatorId) => void;
  onStop: () => void;
  speed: 1 | 2;
  onSpeedChange: (speed: 1 | 2) => void;
  ttsReadout: boolean;
  onTtsReadoutChange: (on: boolean) => void;
}

const CARDS = SCENARIOS.filter((s) => s.featured).map((s, n) => ({
  id: s.id,
  n,
  title: s.title,
  blurb: s.subtitle,
}));

/** Language demos behind the "More languages" toggle (patient speaks in their own script). */
const MORE = SCENARIOS.filter((s) => s.more).map((s) => ({
  id: s.id,
  title: s.title,
  blurb: s.subtitle,
}));

export function SimulatorBar({
  runningId,
  onRun,
  onStop,
  speed,
  onSpeedChange,
  ttsReadout,
  onTtsReadoutChange,
}: SimulatorBarProps) {
  const [moreOpen, setMoreOpen] = useState(false);
  const moreRunning = MORE.some((c) => c.id === runningId);
  const showMore = moreOpen || moreRunning;
  return (
    <section aria-labelledby="sim-heading" className="rounded-xl border border-line bg-surface p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <h2 id="sim-heading" className="text-lg font-bold text-ink">
          Simulate Live Voice
        </h2>
        <div className="flex flex-wrap items-center gap-4">
          <fieldset className="inline-flex rounded-full border border-line p-0.5">
            <legend className="sr-only">Simulator speed</legend>
            {([1, 2] as const).map((s) => (
              <button
                key={s}
                type="button"
                aria-pressed={speed === s}
                aria-label={`Simulator speed ${s}x`}
                onClick={() => onSpeedChange(s)}
                className={`rounded-full px-3 py-1 text-sm font-semibold ${
                  speed === s ? "bg-teal-700 text-white" : "text-ink hover:bg-teal-50"
                }`}
              >
                {s}x
              </button>
            ))}
          </fieldset>
          <label className="flex cursor-pointer items-center gap-2 text-sm font-medium text-ink">
            <input
              type="checkbox"
              checked={ttsReadout}
              onChange={(e) => onTtsReadoutChange(e.target.checked)}
              className="size-4 accent-teal-700"
            />
            Read aloud (TTS)
          </label>
          {runningId ? (
            <button
              type="button"
              onClick={onStop}
              aria-label="Stop simulator"
              className="rounded-lg border border-danger-600 bg-danger-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-danger-700"
            >
              Stop
            </button>
          ) : null}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        {CARDS.map((c) => {
          const running = runningId === c.id;
          return (
            <button
              key={c.id}
              type="button"
              onClick={() => onRun(c.id)}
              disabled={runningId !== null && !running}
              aria-label={`Run simulator ${c.n}: ${c.title}`}
              aria-pressed={running}
              className={`flex flex-col items-start gap-1 rounded-xl border-2 p-4 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                running
                  ? "border-teal-700 bg-teal-50"
                  : c.n === 0
                    ? "border-teal-700 bg-teal-700 text-white hover:bg-teal-800"
                    : "border-line bg-paper hover:border-teal-500 hover:bg-teal-50"
              }`}
            >
              <span
                className={`flex items-center gap-2 text-xs font-semibold tracking-wider uppercase ${
                  c.n === 0 && !running ? "text-white" : "text-teal-700"
                }`}
              >
                {c.n === 0 ? null : (
                  <span className="grid size-5 place-items-center rounded-full bg-teal-700 text-[11px] text-white">
                    {c.n}
                  </span>
                )}
                {running ? "Running…" : "Play"}
              </span>
              <span
                className={`text-base font-bold ${c.n === 0 && !running ? "text-white" : "text-ink"}`}
              >
                {c.title}
              </span>
              <span className={`text-sm ${c.n === 0 && !running ? "text-teal-50" : "text-muted"}`}>
                {c.blurb}
              </span>
            </button>
          );
        })}
      </div>

      <div className="mt-3">
        <button
          type="button"
          onClick={() => setMoreOpen((o) => !o)}
          aria-expanded={showMore}
          aria-controls="sim-more"
          className="inline-flex items-center gap-2 rounded-lg border border-line px-3 py-1.5 text-sm font-semibold text-teal-700 hover:border-teal-500 hover:bg-teal-50"
        >
          {showMore ? "Hide languages" : `More languages (${MORE.length})`}
          <span aria-hidden="true" className="text-xs text-muted">
            English · ಕನ್ನಡ · தமிழ் · తెలుగు · ગુજરાતી · മലയാളം
          </span>
        </button>
        {showMore ? (
          <div id="sim-more" className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {MORE.map((c) => {
              const running = runningId === c.id;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => onRun(c.id)}
                  disabled={runningId !== null && !running}
                  aria-label={`Run simulator: ${c.title}`}
                  aria-pressed={running}
                  className={`flex flex-col items-start gap-1 rounded-xl border-2 p-3 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                    running
                      ? "border-teal-700 bg-teal-50"
                      : "border-line bg-paper hover:border-teal-500 hover:bg-teal-50"
                  }`}
                >
                  <span className="text-xs font-semibold tracking-wider text-teal-700 uppercase">
                    {running ? "Running…" : "Play"}
                  </span>
                  <span className="text-sm font-bold text-ink">{c.title}</span>
                  <span className="text-xs text-muted">{c.blurb}</span>
                </button>
              );
            })}
          </div>
        ) : null}
      </div>
    </section>
  );
}
