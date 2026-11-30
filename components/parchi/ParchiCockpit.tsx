"use client";

import { useCallback, useState } from "react";
import type { LangCode } from "@/lib/clinical/types";
import { savings } from "@/lib/clinical";
import { cancelSpeech } from "@/lib/audio/tts";
import { createInitialState } from "@/lib/workflow/initial";
import type { Stage } from "@/lib/workflow/types";
import { useKeystrokeCounter } from "@/hooks/useKeystrokeCounter";
import { useMicPipeline } from "@/hooks/useMicPipeline";
import { useSimulator } from "@/hooks/useSimulator";
import { useSpeechSupport } from "@/hooks/useSpeechSupport";
import { useVoiceWorkflow } from "@/hooks/useVoiceWorkflow";
import { ClinicalCopilotPanel } from "./ClinicalCopilotPanel";
import { CommandBar } from "./CommandBar";
import { CommitDrawer } from "./CommitDrawer";
import { ControlBar } from "./ControlBar";
import { LangToggle } from "./LangToggle";
import { MicBanner } from "./MicBanner";
import { MicButton } from "./MicButton";
import { NOISE_GATE_DEFAULT_DB } from "./NoiseGateSlider";
import { PrintParchi } from "./PrintParchi";
import { SettingsMenu } from "./SettingsMenu";
import { SimulatorBar } from "./SimulatorBar";
import { SmartParchiPanel } from "./SmartParchiPanel";
import { TopBar } from "./TopBar";
import { Waveform } from "./Waveform";
import { LangBadges } from "./LangBadges";

const CLINIC_NAME = "Shree Sai Clinic, Pune";
const DOCTOR_NAME = "Dr. A. Deshmukh, MBBS";

/**
 * Web Speech listens in ONE language per session, so steer it by consult stage.
 * Auto: Rx dictation is English; conversation is Hindi (handles Hinglish) until
 * the patient's language locks, then that language. Manual: always the pick.
 */
function recognizerLang(
  source: "auto" | "manual",
  locked: boolean,
  patientLang: LangCode,
  stage: Stage,
): LangCode {
  if (source === "manual") return patientLang;
  if (stage === "DICTATING" || stage === "COUNTDOWN" || stage === "SAFETY_HOLD") return "en-IN";
  return locked ? patientLang : "hi-IN";
}

export function ParchiCockpit() {
  const [noiseGateDb, setNoiseGateDb] = useState(NOISE_GATE_DEFAULT_DB);
  const [speed, setSpeed] = useState<1 | 2>(1);
  const [ttsReadout, setTtsReadout] = useState(false);
  const [muted, setMuted] = useState(false);
  const [autoPrint, setAutoPrint] = useState(false);

  const keystrokes = useKeystrokeCounter();
  const speechSupported = useSpeechSupport();

  const { state, dispatch, ingest, interim, setLlmPaused } = useVoiceWorkflow({ autoPrint, muted });

  const manualLang = state.patientLangSource === "manual";
  // Per-utterance text detection in auto mode; the picked language in manual mode.
  const ingestLang: LangCode | "auto" = manualLang ? state.patient.lang : "auto";
  const lang = recognizerLang(
    state.patientLangSource,
    state.patientLangLocked,
    state.patient.lang,
    state.stage,
  );

  const mic = useMicPipeline({
    lang,
    thresholdDb: noiseGateDb,
    onUtterance: (text, meta) =>
      ingest(text, {
        source: "mic",
        lang: ingestLang,
        filtered: meta.filtered ?? undefined,
        peakDb: meta.peakDb,
      }),
    onInterim: interim,
  });

  const sim = useSimulator({
    ingest,
    interim,
    speed,
    ttsReadout,
    setLlmPaused,
    onStart: (scenario) => {
      dispatch({ type: "NEW_PATIENT", now: Date.now() });
      // Language is detected from the scenario's speech, not preset.
      const { lang: _scenarioLang, ...patient } = scenario.patient;
      // Explicit weightKg so a previous preset weight never leaks into a scenario.
      dispatch({ type: "SET_PATIENT", patch: { weightKg: undefined, ...patient } });
    },
  });

  const micOn = mic.running || mic.status === "starting";

  const toggleMic = () => {
    if (micOn) {
      mic.stop();
      return;
    }
    dispatch({ type: "START_CONSULT", now: Date.now() });
    void mic.start();
  };

  const newPatient = () => {
    sim.stop();
    dispatch({ type: "NEW_PATIENT", now: Date.now() });
    dispatch({
      type: "SET_PATIENT",
      patch: { weightKg: undefined, ...createInitialState().patient },
    });
  };

  const confirm = () => dispatch({ type: "CONFIRM", now: Date.now() });

  const changeMuted = useCallback((on: boolean) => {
    setMuted(on);
    if (on) cancelSpeech();
  }, []);

  const micBanner =
    !speechSupported || mic.status === "unsupported"
      ? "unsupported"
      : mic.status === "denied"
        ? "denied"
        : null;

  return (
    <>
      <TopBar
        engine={state.engine}
        consultStartedAt={state.consultStartedAt}
        keystrokes={keystrokes}
        savedInr={Math.round(savings(state.rows).saved)}
        onNewPatient={newPatient}
      />

      <main className="cockpit mx-auto grid w-full max-w-[1600px] flex-1 grid-cols-1 content-start gap-4 px-4 py-4 md:px-6">
        <div className="area-control">
          <ControlBar
            stage={state.stage}
            countdownDeadline={state.countdownDeadline}
            mic={
              <MicButton
                active={micOn}
                stage={state.stage}
                onClick={toggleMic}
                disabled={!speechSupported}
              />
            }
            lang={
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
            }
            settings={
              <SettingsMenu
                noiseGateDb={noiseGateDb}
                onNoiseGateChange={setNoiseGateDb}
                muted={muted}
                onMutedChange={changeMuted}
                autoPrint={autoPrint}
                onAutoPrintChange={setAutoPrint}
              />
            }
            waveform={
              <div className="flex flex-col gap-1.5 sm:flex-row sm:items-center sm:gap-3">
                <div className="min-w-0 flex-1">
                  <Waveform
                    getLevels={mic.getLevels}
                    thresholdDb={noiseGateDb}
                    currentDb={mic.currentDb}
                    simulated={sim.runningId !== null}
                  />
                </div>
                <LangBadges detectedLangs={state.detectedLangs} />
              </div>
            }
            banner={<MicBanner variant={micBanner} />}
          />
        </div>

        <div className="area-wispr">
          <CommandBar onSubmit={(text) => ingest(text, { source: "text", lang: ingestLang })} />
        </div>

        <div className="area-parchi">
          <SmartParchiPanel
            state={state}
            onResolve={(flagId, optionIndex) =>
              dispatch({ type: "RESOLVE_FLAG", flagId, optionIndex, now: Date.now() })
            }
            onDelete={(line) => dispatch({ type: "DELETE_LINE", line, now: Date.now() })}
            onConfirm={confirm}
            onDone={confirm}
            onSetPatient={(patch) => dispatch({ type: "SET_PATIENT", patch, now: Date.now() })}
          />
        </div>

        <div className="area-commit empty:hidden">
          <CommitDrawer
            state={state}
            autoPrint={autoPrint}
            onAutoPrintChange={setAutoPrint}
            onPrint={() => window.print()}
            onReopen={() => dispatch({ type: "REOPEN", now: Date.now() })}
            onNewPatient={newPatient}
          />
        </div>

        <div className="area-copilot">
          <ClinicalCopilotPanel state={state} />
        </div>

        <div className="area-demo">
          <SimulatorBar
            runningId={sim.runningId}
            onRun={sim.run}
            onStop={sim.stop}
            speed={speed}
            onSpeedChange={setSpeed}
            ttsReadout={ttsReadout}
            onTtsReadoutChange={setTtsReadout}
          />
        </div>
      </main>

      <PrintParchi state={state} clinicName={CLINIC_NAME} doctorName={DOCTOR_NAME} />
    </>
  );
}
