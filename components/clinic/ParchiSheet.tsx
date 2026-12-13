"use client";

import { forwardRef } from "react";
import { AdviceList } from "@/components/parchi/AdviceList";
import { DiagnosisCard } from "@/components/parchi/DiagnosisCard";
import { LabList } from "@/components/parchi/LabList";
import { PatientContextSwitcher } from "@/components/parchi/PatientContextSwitcher";
import { PrescriptionTable } from "@/components/parchi/PrescriptionTable";
import { PreviousVisitCard } from "@/components/parchi/PreviousVisitCard";
import { SmartActions } from "@/components/parchi/SmartActions";
import { VitalsStrip } from "@/components/parchi/VitalsStrip";
import type { ConsultSession } from "@/hooks/useConsultSession";
import { repeatableMeds } from "@/lib/workflow/reducer";

interface ParchiSheetProps {
  session: ConsultSession;
  onScanVisit: () => void;
}

export const ParchiSheet = forwardRef<HTMLElement, ParchiSheetProps>(function ParchiSheet(
  { session, onScanVisit },
  ref,
) {
  const { state, actions, settings } = session;
  const committed = state.stage === "COMMITTED";
  const hasOpenFlag = state.rows.some((r) => r.flags.length > 0 && !r.confirmed);
  const canConfirm =
    state.rows.length > 0 && !hasOpenFlag && state.stage !== "IDLE" && state.stage !== "COMMITTED";

  return (
    <section
      ref={ref}
      aria-labelledby="parchi-heading"
      className="flex min-w-0 scroll-mt-20 flex-col gap-4 rounded-2xl border border-line bg-surface p-4 shadow-sm md:p-6"
    >
      <h2 id="parchi-heading" className="sr-only">
        Parchi
      </h2>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <PatientContextSwitcher
          patient={state.patient}
          disabled={committed}
          onSelect={actions.setPatient}
        />
        <button
          type="button"
          onClick={onScanVisit}
          className="min-h-11 rounded-lg border border-teal-700 bg-surface px-4 text-sm font-semibold whitespace-nowrap text-teal-800 hover:bg-teal-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600"
        >
          Scan old parchi
        </button>
      </div>
      <VitalsStrip patient={state.patient} />
      {state.previousVisit ? (
        <PreviousVisitCard
          visit={state.previousVisit}
          stage={state.stage}
          repeatCount={repeatableMeds(state, state.previousVisit).length}
          onRepeat={actions.repeatPrevious}
          onDismiss={actions.dismissPrevious}
        />
      ) : null}
      {state.diagnosis ? <DiagnosisCard diagnosis={state.diagnosis} /> : null}
      <PrescriptionTable
        rows={state.rows}
        locked={committed}
        onResolve={actions.resolveFlag}
        onDelete={actions.deleteLine}
        showGeneric={settings.showGeneric}
        onShowGenericChange={settings.setShowGeneric}
      />
      {state.labs.length > 0 ? <LabList labs={state.labs} /> : null}
      <AdviceList advice={state.advice} locked={committed} onRemove={actions.removeAdvice} />
      <SmartActions
        canConfirm={canConfirm}
        committed={committed}
        onDone={actions.done}
      />
    </section>
  );
});
