import type { WorkflowState } from "@/lib/workflow/types";
import { Differentials } from "./Differentials";
import { NudgeCards } from "./NudgeCards";
import { SecondOpinionCard } from "./SecondOpinionCard";
import { SymptomTimeline } from "./SymptomTimeline";
import { TranscriptStream } from "./TranscriptStream";

interface ClinicalCopilotPanelProps {
  state: WorkflowState;
  onResolveFinding: (findingId: string, decision: "accept" | "override", reason?: string) => void;
  onRelabel?: (id: string, speaker: "doctor" | "patient") => void;
}

export function ClinicalCopilotPanel({
  state,
  onResolveFinding,
  onRelabel,
}: ClinicalCopilotPanelProps) {
  return (
    <section aria-labelledby="copilot-heading" className="flex min-w-0 flex-col gap-4">
      <h2 id="copilot-heading" className="text-lg font-bold text-ink">
        Live Clinical Copilot
      </h2>
      <TranscriptStream
        lines={state.transcript}
        interim={state.interim}
        filtered={state.filteredLog}
        onRelabel={onRelabel}
      />
      <SymptomTimeline symptoms={state.symptoms} />
      <NudgeCards nudges={state.nudges} />
      <Differentials items={state.differentials} labs={state.labs} />
      <SecondOpinionCard state={state} onResolve={onResolveFinding} />
    </section>
  );
}
