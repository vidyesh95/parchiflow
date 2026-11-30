import type { WorkflowState } from "@/lib/workflow/types";
import { Differentials } from "./Differentials";
import { NudgeCards } from "./NudgeCards";
import { SymptomTimeline } from "./SymptomTimeline";
import { TranscriptStream } from "./TranscriptStream";

interface ClinicalCopilotPanelProps {
  state: WorkflowState;
}

export function ClinicalCopilotPanel({ state }: ClinicalCopilotPanelProps) {
  return (
    <section
      aria-labelledby="copilot-heading"
      className="flex min-w-0 flex-col gap-3 rounded-xl border border-line bg-surface p-4"
    >
      <h2 id="copilot-heading" className="text-lg font-bold text-ink">
        Live Clinical Copilot
      </h2>
      <TranscriptStream
        lines={state.transcript}
        interim={state.interim}
        filtered={state.filteredLog}
      />
      <SymptomTimeline symptoms={state.symptoms} />
      <NudgeCards nudges={state.nudges} />
      <Differentials items={state.differentials} />
    </section>
  );
}
