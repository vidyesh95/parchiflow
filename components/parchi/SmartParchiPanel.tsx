import { instructionFor } from "@/lib/clinical";
import type { WorkflowState } from "@/lib/workflow/types";
import { CountdownRing } from "./CountdownRing";
import { DiagnosisCard } from "./DiagnosisCard";
import { LabList } from "./LabList";
import { PatientCard } from "./PatientCard";
import { PatientContextSwitcher, type PresetPatch } from "./PatientContextSwitcher";
import { VitalsStrip } from "./VitalsStrip";
import { PrescriptionTable } from "./PrescriptionTable";
import { RegionalInstructions } from "./RegionalInstructions";
import { SmartActions } from "./SmartActions";

interface SmartParchiPanelProps {
  state: WorkflowState;
  onResolve: (flagId: string, optionIndex: number) => void;
  onDelete: (line: number) => void;
  onConfirm: () => void;
  onDone: () => void;
  onSetPatient: (patch: PresetPatch) => void;
}

export function SmartParchiPanel({
  state,
  onResolve,
  onDelete,
  onConfirm,
  onDone,
  onSetPatient,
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
      <PatientContextSwitcher
        patient={state.patient}
        disabled={state.stage === "COMMITTED"}
        onSelect={onSetPatient}
      />
      <VitalsStrip patient={state.patient} />
      <PatientCard
        patient={state.patient}
        langSource={state.patientLangSource}
        langLocked={state.patientLangLocked}
      />
      <DiagnosisCard diagnosis={state.diagnosis} />
      <PrescriptionTable
        rows={state.rows}
        locked={state.stage === "COMMITTED"}
        onResolve={onResolve}
        onDelete={onDelete}
      />
      <LabList labs={state.labs} />
      <RegionalInstructions rows={instructions} english={english} lang={lang} />
      <SmartActions
        canConfirm={canConfirm}
        committed={state.stage === "COMMITTED"}
        onConfirm={onConfirm}
        onDone={onDone}
      />
    </section>
  );
}
