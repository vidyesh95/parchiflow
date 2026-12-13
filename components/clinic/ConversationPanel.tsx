"use client";

import { Differentials } from "@/components/parchi/Differentials";
import { NudgeCards } from "@/components/parchi/NudgeCards";
import { SecondOpinionCard } from "@/components/parchi/SecondOpinionCard";
import { SymptomTimeline } from "@/components/parchi/SymptomTimeline";
import { TranscriptStream } from "@/components/parchi/TranscriptStream";
import type { ConsultSession } from "@/hooks/useConsultSession";

export function ConversationPanel({ session }: { session: ConsultSession }) {
  const { state, actions } = session;
  return (
    <section aria-labelledby="conversation-heading" className="flex min-w-0 flex-col gap-4">
      <h2 id="conversation-heading" className="text-lg font-bold text-ink">
        Conversation
      </h2>
      <TranscriptStream
        lines={state.transcript}
        interim={state.interim}
        filtered={state.filteredLog}
        onRelabel={actions.relabel}
      />
      {state.nudges.length > 0 ? (
        <div className="flex flex-col gap-2">
          <h3 className="text-sm font-semibold text-muted">Not asked yet</h3>
          <NudgeCards nudges={state.nudges} />
        </div>
      ) : null}
      <SecondOpinionCard state={state} onResolve={actions.resolveFinding} />
      <details className="group rounded-xl border border-line bg-surface">
        <summary className="flex min-h-11 cursor-pointer items-center px-4 text-sm font-semibold text-ink">
          More detail
        </summary>
        <div className="flex flex-col gap-4 border-t border-line p-4">
          <SymptomTimeline symptoms={state.symptoms} />
          <Differentials items={state.differentials} labs={state.labs} />
        </div>
      </details>
    </section>
  );
}
