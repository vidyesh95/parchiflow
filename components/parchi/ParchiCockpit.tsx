"use client";

import { useCallback, useState } from "react";
import type { LangCode } from "@/lib/clinical/types";
import { savings } from "@/lib/clinical";
import { unlockChime } from "@/lib/audio/chime";
import { COMMAND_FLOOR_DB } from "@/lib/audio/noise-gate";
import { detectCommand } from "@/lib/clinical/commands";
import { cancelSpeech } from "@/lib/audio/tts";
import { createEarlyCommandTracker } from "@/lib/workflow/early-command";
import { createInitialState } from "@/lib/workflow/initial";
import { canLoadPreviousVisit } from "@/lib/workflow/reducer";
import { VISIT_PREFIX } from "@/lib/visit/codec";
import { followUpCodeFor } from "@/lib/visit/follow-up";
import type { PreviousVisit } from "@/lib/visit/types";
import type { Stage } from "@/lib/workflow/types";
import { useHotkeys } from "@/hooks/useHotkeys";
import { useLiveInterpreter } from "@/hooks/useLiveInterpreter";
import { useKeystrokeCounter } from "@/hooks/useKeystrokeCounter";
import { useMicPipeline } from "@/hooks/useMicPipeline";
import { useSttAvailable } from "@/hooks/useSttAvailable";
import { useShowGeneric } from "@/hooks/useShowGeneric";
import { useSimulator } from "@/hooks/useSimulator";
import { useSpeechSupport } from "@/hooks/useSpeechSupport";
import { useConsultRecord } from "@/hooks/useConsultRecord";
import { useVoiceWorkflow } from "@/hooks/useVoiceWorkflow";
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
import { NOISE_GATE_DEFAULT_DB, NoiseGateSlider } from "./NoiseGateSlider";
import { TrySaying } from "./TrySaying";
import { PatientQueue } from "./PatientQueue";
import { PrintParchi } from "./PrintParchi";
import { ScanVisitDialog } from "./ScanVisitDialog";
import { SimulatorBar } from "./SimulatorBar";
import { SmartParchiPanel } from "./SmartParchiPanel";
import { TopBar } from "./TopBar";

const CLINIC_NAME = "Shree Sai Clinic, Virar";
const DOCTOR_NAME = "Dr. A. Deshmukh, MBBS";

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

/**
 * Web Speech listens in ONE language per session, so steer it by consult stage.
 * Auto: English (en-IN) throughout; the patient's language is detected from the
 * romanised text. Manual: the picked language for the conversation; dictation
 * is English in both modes.
 */
/** Workflow commands are never the interpreter's echo, so they get through its mic lock. */
const LOCK_BYPASS = new Set([
  "start_dictation",
  "done",
  "confirm",
  "new_patient",
  "repeat_previous",
]);
function bypassesInterpreterLock(text: string): boolean {
  const cmd = detectCommand(text);
  return cmd !== null && LOCK_BYPASS.has(cmd.type);
}

function recognizerLang(
  source: "auto" | "manual",
  patientLang: LangCode,
  stage: Stage,
  interpreter?: { active: boolean; turn: "doctor" | "patient" },
): LangCode {
  // Rx dictation is English in both modes; the drug parser is strongest on en-IN text.
  if (
    stage === "DICTATING" ||
    stage === "COUNTDOWN" ||
    stage === "REVIEW" ||
    stage === "SAFETY_HOLD"
  ) {
    return "en-IN";
  }
  // Live interpreter: the doctor's turn is English, the patient's turn is their language.
  if (interpreter?.active) return interpreter.turn === "patient" ? patientLang : "en-IN";
  if (source === "manual") return patientLang;
  // Auto: stay on en-IN. Chrome en-IN keeps the doctor's English (commands,
  // drug names, TDS/BD) in Latin script and writes Hinglish/Marathi
  // romanised, which lang-detect and the lexicon both understand. Listening
  // in hi-IN/mr-IN turned English into Devanagari and broke dictation.
  return "en-IN";
}

export function ParchiCockpit() {
  const [noiseGateDb, setNoiseGateDb] = useState(NOISE_GATE_DEFAULT_DB);
  const [speed, setSpeed] = useState<1 | 2>(1);
  const [ttsReadout, setTtsReadout] = useState(true); // simulator demos are heard by default
  const [muted, setMuted] = useState(false);
  const [autoPrint, setAutoPrint] = useState(false);
  // Gemini speech: on by default in Auto (detects Hindi / Marathi / English by itself).
  const [geminiSpeech, setGeminiSpeech] = useState(true);
  const sttAvailable = useSttAvailable();
  const [showGeneric, setShowGeneric] = useShowGeneric();
  const [scanOpen, setScanOpen] = useState(false);

  const keystrokes = useKeystrokeCounter();
  const speechSupported = useSpeechSupport();

  const consult = useConsultRecord();
  const { state, dispatch, ingest, interim, setLlmPaused } = useVoiceWorkflow({
    autoPrint,
    muted,
    onTransition: consult.onTransition,
  });
  const interp = useLiveInterpreter({ state, ingest, dispatch, muted });
  useHotkeys(ingest, interp.toggleTurn);

  const manualLang = state.patientLangSource === "manual";
  // Per-utterance text detection in auto mode; the picked language in manual mode.
  const ingestLang: LangCode | "auto" = manualLang ? state.patient.lang : "auto";
  const lang = recognizerLang(state.patientLangSource, state.patient.lang, state.stage, {
    active: interp.active,
    turn: interp.turn,
  });

  // Fires "write parchi" / "done parchi" from interim speech so the chime is
  // immediate instead of waiting for Chrome's end-of-phrase silence.
  const [earlyCommands] = useState(createEarlyCommandTracker);

  // Auto only: a hand-picked language and the interpreter's turns keep Chrome, which listens in one.
  const speechEngine =
    sttAvailable && geminiSpeech && !manualLang && !interp.active ? "gemini" : "chrome";

  const mic = useMicPipeline({
    lang,
    thresholdDb: noiseGateDb,
    speechEngine,
    onUtterance: (text, meta) => {
      // Gemini names the language it heard; Chrome leaves it to text detection ("auto").
      const lineLang: LangCode | "auto" = !manualLang && meta.lang ? meta.lang : ingestLang;
      const toIngest = earlyCommands.onFinal(text, Date.now());
      if (toIngest === null) return; // duplicate of a command already fired
      // The interpreter is (or just was) speaking: what the mic heard is its own echo. Checked even
      // after the stage leaves LISTENING (its voice can outlast a "Write parchi"); commands still pass.
      if (!meta.filtered && interp.isLocked() && !bypassesInterpreterLock(toIngest)) {
        ingest(toIngest, {
          source: "mic",
          lang: lineLang,
          filtered: "tts-echo",
          peakDb: meta.peakDb,
        });
        return;
      }
      if (interp.active && !meta.filtered) {
        interp.handle(toIngest, { source: "mic", peakDb: meta.peakDb });
        return;
      }
      ingest(toIngest, {
        source: "mic",
        lang: lineLang,
        filtered: meta.filtered ?? undefined,
        peakDb: meta.peakDb,
      });
    },
    onInterim: (text, info) => {
      if (interp.isLocked()) return;
      interim(text);
      // Early commands also need a mic level at the command floor.
      if (info.recentPeakDb < COMMAND_FLOOR_DB) return;
      const early = earlyCommands.onInterim(text, Date.now());
      if (early) {
        ingest(early === "done" ? "Done parchi" : "Write parchi", {
          source: "mic",
          lang: "en-IN",
          speaker: "doctor",
        });
      }
    },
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
    unlockChime(); // inside the tap gesture, so later chimes are audible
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
  // "Done parchi" button behaves like the voice command: first press opens
  // review (doctor confirms there); pressing it again in review syncs.
  const done = () => ingest("Done parchi", { source: "text", lang: "en-IN", speaker: "doctor" });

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

  // While ParchiFlow is asking a safety question ("Shall I drop X?"), the chips answer that question
  // (Yes / No, because…), not a lower-priority flag on the same line.
  const openLine =
    state.askedFindingId === null ? state.rows.find((r) => r.flags.length > 0) : undefined;
  const holdHint = openLine
    ? {
        line: openLine.line,
        options: (openLine.flags[0]?.options ?? [])
          .filter((o) => o.action !== "delete" && o.action !== "keep")
          .map((o) => o.label),
      }
    : null;

  // Typed input (command bar, "Try saying" chips) goes the same way as speech.
  const sendText = (text: string) => {
    // A follow-up code is for the scanner only: never the analyzer, Gemini or the interpreter.
    if (text.includes(VISIT_PREFIX)) return;
    if (interp.active) interp.handle(text, { source: "text" });
    else ingest(text, { source: "text", lang: ingestLang });
  };

  const loadVisit = (visit: PreviousVisit) => {
    dispatch({ type: "LOAD_PREVIOUS_VISIT", visit, now: Date.now() });
  };
  /** Command-bar path (USB scanner): returns the refusal reason shown under the bar. */
  const loadVisitFromBar = (visit: PreviousVisit): string | void => {
    if (!canLoadPreviousVisit(state))
      return "Finish this patient first (Done or Next patient), then scan.";
    loadVisit(visit);
  };

  return (
    <>
      <AssistantCaption />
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
            onConfirm={confirm}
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
