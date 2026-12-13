import { instructionFor } from "@/lib/clinical";
import { repeatableMeds } from "@/lib/workflow/reducer";
import type { WorkflowState } from "@/lib/workflow/types";
import { AdviceList } from "./AdviceList";
import { CountdownRing } from "./CountdownRing";
import { DiagnosisCard } from "./DiagnosisCard";
import { LabList } from "./LabList";
import { PatientCard } from "./PatientCard";
import { PatientContextSwitcher, type PresetPatch } from "./PatientContextSwitcher";
import { PreviousVisitCard } from "./PreviousVisitCard";
import { VitalsStrip } from "./VitalsStrip";
import { PrescriptionTable } from "./PrescriptionTable";
import { RegionalInstructions } from "./RegionalInstructions";
import { SmartActions } from "./SmartActions";

interface SmartParchiPanelProps {
  state: WorkflowState;
  onResolve: (flagId: string, optionIndex: number) => void;
  onDelete: (line: number) => void;
  onRemoveAdvice: (id: string) => void;
  onConfirm: () => void;
  onDone: () => void;
  onSetPatient: (patch: PresetPatch) => void;
  onScanVisit: () => void;
  onRepeatPrevious: () => void;
  onDismissPrevious: () => void;
  showGeneric: boolean;
  onShowGenericChange: (on: boolean) => void;
}

function ReviewBanner() {
  return (
    <output className="flex items-start gap-3 rounded-xl border border-amber-300 bg-amber-50 p-3 text-ink">
      <svg
        viewBox="0 0 24 24"
        className="mt-0.5 size-6 shrink-0 text-amber-700"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden
      >
        <circle cx="12" cy="12" r="9" />
        <path d="M12 7.5v5M12 16h.01" />
      </svg>
      <div className="text-sm leading-snug">
        <p className="font-bold text-amber-900">Review before sync</p>
        <p>Say &ldquo;Confirm&rdquo; or tap Confirm &amp; Sync to finish.</p>
        <p className="text-muted">
          To edit: say &ldquo;Line 2 hatao&rdquo;, &ldquo;Add Tab &hellip;&rdquo;, dictate another
          line, or tap &times; on a row.
        </p>
      </div>
    </output>
  );
}

export function SmartParchiPanel({
  state,
  onResolve,
  onDelete,
  onRemoveAdvice,
  onConfirm,
  onDone,
  onSetPatient,
  onScanVisit,
  onRepeatPrevious,
  onDismissPrevious,
  showGeneric,
  onShowGenericChange,
}: SmartParchiPanelProps) {
  const hasOpenFlag = state.rows.some((r) => r.flags.length > 0 && !r.confirmed);
  const canConfirm =
    state.rows.length > 0 && !hasOpenFlag && state.stage !== "IDLE" && state.stage !== "COMMITTED";

  const lang = state.patient.lang;
  const instructions = state.rows.map((r) => instructionFor(r, lang));
  const english = state.rows.map((r) => instructionFor(r, "en-IN"));

  return (
    <section
      aria-labelledby="parchi-heading"
      className="flex min-w-0 flex-col gap-4 rounded-2xl border-2 border-teal-700 bg-surface p-4 md:p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="parchi-heading" className="text-lg font-bold text-ink">
          Smart Parchi
        </h2>
        <CountdownRing
          stage={state.stage}
          deadline={state.countdownDeadline}
          frozenRemainingMs={state.frozenRemainingMs}
        />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <PatientContextSwitcher
          patient={state.patient}
          disabled={state.stage === "COMMITTED"}
          onSelect={onSetPatient}
        />
        <button
          type="button"
          onClick={onScanVisit}
          className="rounded-lg border border-teal-600 bg-surface px-3 py-1.5 text-sm font-semibold whitespace-nowrap text-teal-700 hover:bg-teal-50"
        >
          Scan old parchi
        </button>
      </div>
      <VitalsStrip patient={state.patient} />
      <PatientCard
        patient={state.patient}
        langSource={state.patientLangSource}
        langLocked={state.patientLangLocked}
      />
      {state.previousVisit ? (
        <PreviousVisitCard
          visit={state.previousVisit}
          stage={state.stage}
          repeatCount={repeatableMeds(state, state.previousVisit).length}
          onRepeat={onRepeatPrevious}
          onDismiss={onDismissPrevious}
        />
      ) : null}
      <DiagnosisCard diagnosis={state.diagnosis} />
      <PrescriptionTable
        rows={state.rows}
        locked={state.stage === "COMMITTED"}
        onResolve={onResolve}
        onDelete={onDelete}
        showGeneric={showGeneric}
        onShowGenericChange={onShowGenericChange}
      />
      <LabList labs={state.labs} />
      <AdviceList
        advice={state.advice}
        locked={state.stage === "COMMITTED"}
        onRemove={onRemoveAdvice}
      />
      <RegionalInstructions rows={instructions} english={english} lang={lang} />
      {state.stage === "REVIEW" ? <ReviewBanner /> : null}
      <SmartActions
        canConfirm={canConfirm}
        committed={state.stage === "COMMITTED"}
        onConfirm={onConfirm}
        onDone={onDone}
      />
    </section>
  );
}
