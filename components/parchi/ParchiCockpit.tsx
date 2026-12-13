"use client";

import Link from "next/link";
import { useState } from "react";
import { savings } from "@/lib/clinical";
import { followUpCodeFor } from "@/lib/visit/follow-up";
import { canLoadPreviousVisit } from "@/lib/workflow/reducer";
import { CLINIC_NAME, DOCTOR_NAME } from "@/lib/ui/clinic";
import { useConsultSession } from "@/hooks/useConsultSession";
import { useKeystrokeCounter } from "@/hooks/useKeystrokeCounter";
import { unlockChime } from "@/lib/audio/chime";
import { SCENARIOS } from "@/data/scenarios";
import { AssistantCaption } from "./AssistantCaption";
import { ClinicalCopilotPanel } from "./ClinicalCopilotPanel";
import { DebugPanel, debugRowsFromLines } from "./DebugPanel";
import { DictatingBanner } from "./DictatingBanner";
import { CommandBar } from "./CommandBar";
import { CommitDrawer } from "./CommitDrawer";
import { InterpreterControl } from "./InterpreterControl";
import { KpiBar } from "./KpiBar";
import { LangToggle } from "./LangToggle";
import { MicBanner } from "./MicBanner";
import { MicButton } from "./MicButton";
import { NoiseGateSlider } from "./NoiseGateSlider";
import { TrySaying } from "./TrySaying";
import { PatientQueue } from "./PatientQueue";
import { PrintParchi } from "./PrintParchi";
import { ScanVisitDialog } from "./ScanVisitDialog";
import { SimulatorBar } from "./SimulatorBar";
import { SmartParchiPanel } from "./SmartParchiPanel";
import { TopBar } from "./TopBar";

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
    <label className="flex cursor-pointer items-center gap-2 text-sm font-medium text-ink">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="size-4 accent-teal-700"
      />
      {label}
    </label>
  );
}

export function ParchiCockpit() {
  const session = useConsultSession();
  const { state, dispatch, mic, micOn, micBanner, speechSupported, sttAvailable, interp, sim } =
    session;
  const { holdHint, consult, actions } = session;
  const { toggleMic, newPatient, done, sendText, loadVisit, loadVisitFromBar } = actions;
  const {
    muted,
    setMuted: changeMuted,
    autoPrint,
    setAutoPrint,
    geminiSpeech,
    setGeminiSpeech,
    noiseGateDb,
    setNoiseGateDb,
    showGeneric,
    setShowGeneric,
    speed,
    setSpeed,
    ttsReadout,
    setTtsReadout,
  } = session.settings;
  const [scanOpen, setScanOpen] = useState(false);
  const keystrokes = useKeystrokeCounter();

  return (
    <>
      <AssistantCaption />
      <Link
        href="/"
        className="bg-ink px-4 py-1.5 text-center text-xs font-semibold text-paper underline-offset-2 hover:underline"
      >
        Demo &amp; simulator · ← Back to the clinic app
      </Link>
      <TopBar
        stage={state.stage}
        engine={state.engine}
        geminiModel={state.geminiModel}
        geminiUses={state.geminiUses}
        detectedLangs={state.detectedLangs}
        consultStartedAt={state.consultStartedAt}
        countdownDeadline={state.countdownDeadline}
        keystrokes={keystrokes}
        savedInr={Math.round(savings(state.rows).saved)}
        showGeneric={showGeneric}
        thresholdDb={noiseGateDb}
        currentDb={mic.currentDb}
        getLevels={mic.getLevels}
        speech={mic.engine}
        simulated={sim.runningId !== null}
        onNewPatient={newPatient}
      />
      <KpiBar
        stage={state.stage}
        consultStartedAt={state.consultStartedAt}
        committedAt={state.committedAt}
        simulated={state.simulatedConsult}
      />

      <main className="mx-auto flex w-full max-w-[1600px] flex-1 flex-col gap-4 px-4 py-4 md:px-6">
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-x-8 gap-y-3">
            <MicButton
              active={micOn}
              stage={state.stage}
              onClick={toggleMic}
              disabled={!speechSupported}
            />
            <LangToggle
              source={state.patientLangSource}
              lang={state.patient.lang}
              locked={state.patientLangLocked}
              onChange={(mode) =>
                dispatch(
                  mode === "auto"
                    ? { type: "SET_LANG_MODE", mode: "auto" }
                    : { type: "SET_LANG_MODE", mode: "manual", lang: mode },
                )
              }
            />
            <NoiseGateSlider value={noiseGateDb} onChange={setNoiseGateDb} />
            <InterpreterControl
              enabled={interp.enabled}
              onEnabledChange={interp.setEnabled}
              patientLang={state.patient.lang}
              langPicked={state.patientLangSource === "manual" && state.patient.lang !== "en-IN"}
              active={interp.active}
              turn={interp.turn}
              onTurnChange={interp.setTurn}
              busy={interp.busy}
            />
          </div>
          <TrySaying
            stage={state.stage}
            rowCount={state.rows.length}
            hold={holdHint}
            onSay={sendText}
          />
          <DictatingBanner stage={state.stage} />
          <MicBanner variant={micBanner} />
          <fieldset className="flex flex-wrap items-center gap-x-6 gap-y-2">
            <legend className="sr-only">Voice settings</legend>
            <Toggle checked={muted} onChange={changeMuted} label="Mute voice prompts" />
            <Toggle checked={autoPrint} onChange={setAutoPrint} label="Auto-print on commit" />
            {sttAvailable ? (
              <Toggle
                checked={geminiSpeech}
                onChange={setGeminiSpeech}
                label="✦ Gemini speech (Auto: Hindi, Marathi, English)"
              />
            ) : null}
          </fieldset>
        </div>

        <SimulatorBar
          runningId={sim.runningId}
          onRun={(id) => {
            unlockChime();
            sim.run(id);
          }}
          onStop={sim.stop}
          speed={speed}
          onSpeedChange={setSpeed}
          ttsReadout={ttsReadout}
          onTtsReadoutChange={setTtsReadout}
        />

        <PatientQueue
          consultStartedAt={state.consultStartedAt}
          lastCommand={state.lastCommand}
          onNewPatient={() => dispatch({ type: "NEW_PATIENT", now: Date.now() })}
          onLoadPatient={(patch) => dispatch({ type: "SET_PATIENT", patch, now: Date.now() })}
          simulatorPatientName={SCENARIOS.find((s) => s.id === sim.runningId)?.patient.name ?? null}
        />

        <CommandBar onSubmit={sendText} onLoadVisit={loadVisitFromBar} />

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
          <ClinicalCopilotPanel
            state={state}
            onRelabel={(id, speaker) => dispatch({ type: "RELABEL_LINE", id, speaker })}
            onResolveFinding={(findingId, decision, reason) =>
              dispatch({ type: "RESOLVE_FINDING", findingId, decision, reason, now: Date.now() })
            }
          />
          <SmartParchiPanel
            state={state}
            onResolve={(flagId, optionIndex) =>
              dispatch({ type: "RESOLVE_FLAG", flagId, optionIndex, now: Date.now() })
            }
            onDelete={(line) => dispatch({ type: "DELETE_LINE", line, now: Date.now() })}
            onRemoveAdvice={(id) => dispatch({ type: "REMOVE_ADVICE", id })}
            onDone={done}
            onSetPatient={(patch) => dispatch({ type: "SET_PATIENT", patch, now: Date.now() })}
            onScanVisit={() => setScanOpen(true)}
            onRepeatPrevious={() => dispatch({ type: "REPEAT_PREVIOUS", now: Date.now() })}
            onDismissPrevious={() => dispatch({ type: "CLEAR_PREVIOUS_VISIT" })}
            showGeneric={showGeneric}
            onShowGenericChange={setShowGeneric}
          />
        </div>

        <CommitDrawer
          state={state}
          autoPrint={autoPrint}
          onAutoPrintChange={setAutoPrint}
          onPrint={() => window.print()}
          onReopen={() => dispatch({ type: "REOPEN", now: Date.now() })}
          onNewPatient={newPatient}
          record={consult.record}
          commitHash={consult.commitHash}
          verifyUrl={consult.verifyUrl}
          followUpCode={
            state.stage === "COMMITTED" ? followUpCodeFor(state, consult.commitHash) : ""
          }
          showGeneric={showGeneric}
        />
      </main>

      <ScanVisitDialog
        open={scanOpen}
        onClose={() => setScanOpen(false)}
        onLoadVisit={loadVisit}
        canLoad={canLoadPreviousVisit(state)}
      />

      <PrintParchi
        state={state}
        clinicName={CLINIC_NAME}
        doctorName={DOCTOR_NAME}
        recordHash={consult.commitHash}
        verifyOrigin={consult.origin}
        showGeneric={showGeneric}
      />
      <DebugPanel
        rows={debugRowsFromLines([...state.transcript, ...state.filteredLog])}
        currentDb={mic.currentDb ?? undefined}
      />
    </>
  );
}
