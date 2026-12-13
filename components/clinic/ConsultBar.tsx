"use client";

import { InterpreterStatus } from "@/components/clinic/InterpreterStatus";
import { CountdownRing } from "@/components/parchi/CountdownRing";
import { MicBanner } from "@/components/parchi/MicBanner";
import { MicButton } from "@/components/parchi/MicButton";
import { Waveform } from "@/components/parchi/Waveform";
import { trySaying } from "@/lib/ui/try-saying";
import type { ConsultSession } from "@/hooks/useConsultSession";
import type { Stage } from "@/lib/workflow/types";

const STATUS: Record<Stage, string> = {
  IDLE: "Tap the mic to start",
  LISTENING: "Listening…",
  DICTATING: "Writing parchi: say the medicines",
  COUNTDOWN: "Saving in a moment…",
  REVIEW: "Check, then say Done parchi",
  SAFETY_HOLD: "Safety check needed",
  COMMITTED: "Parchi done",
};

export function ConsultBar({ session }: { session: ConsultSession }) {
  const { state, interp, mic, micOn, micBanner, speechSupported, holdHint, actions, settings } =
    session;
  const hints = trySaying(state.stage, state.rows.length, holdHint);
  const hint =
    holdHint && holdHint.options.length > 0 ? (
      <>Say or tap: {holdHint.options.map((o) => `“${o}”`).join(" or ")}</>
    ) : hints[0] ? (
      <>Say “{hints[0]}”</>
    ) : null;
  const hold = state.stage === "SAFETY_HOLD";
  const empty = state.stage === "IDLE" && state.transcript.length === 0;

  return (
    <section aria-label="Consult" className="rounded-2xl border border-line bg-surface p-4 md:p-5">
      <div className="flex flex-wrap items-center gap-x-8 gap-y-4">
        <MicButton
          active={micOn}
          stage={state.stage}
          onClick={actions.toggleMic}
          disabled={!speechSupported}
          compact
        />
        <div className="min-w-0 flex-1 basis-64">
          <p
            aria-live="polite"
            className={`text-2xl font-bold md:text-3xl ${hold ? "text-amber-900" : "text-ink"}`}
          >
            {STATUS[state.stage]}
          </p>
          {hint && !empty ? <p className="mt-1 text-base text-muted">{hint}</p> : null}
          {empty ? (
            <p className="mt-2 text-base text-ink">
              Talk to your patient as usual. Say &ldquo;Write parchi&rdquo; when you&rsquo;re ready
              to prescribe.
            </p>
          ) : null}
        </div>
        {state.stage === "COUNTDOWN" || hold ? (
          <CountdownRing
            stage={state.stage}
            deadline={state.countdownDeadline}
            frozenRemainingMs={state.frozenRemainingMs}
          />
        ) : null}
      </div>
      {micOn ? (
        <div className="mt-4">
          <Waveform
            getLevels={mic.getLevels}
            thresholdDb={settings.noiseGateDb}
            currentDb={mic.currentDb}
          />
        </div>
      ) : null}
      <div className="mt-4 flex flex-wrap items-center gap-x-8 gap-y-3 border-t border-line pt-4">
        <InterpreterStatus
          enabled={interp.enabled}
          onEnabledChange={interp.setEnabled}
          patientLang={state.patient.lang}
          langKnown={state.patientLangLocked}
          busy={interp.busy}
        />
      </div>
      <div className="mt-3 empty:hidden">
        <MicBanner variant={micBanner} />
      </div>
    </section>
  );
}
