"use client";

import { useCallback, useRef, useState } from "react";
import { AssistantCaption } from "@/components/parchi/AssistantCaption";
import { CommandBar } from "@/components/parchi/CommandBar";
import { CommitDrawer } from "@/components/parchi/CommitDrawer";
import { PrintParchi } from "@/components/parchi/PrintParchi";
import { ScanVisitDialog } from "@/components/parchi/ScanVisitDialog";
import { useConsultSession } from "@/hooks/useConsultSession";
import { followUpCodeFor } from "@/lib/visit/follow-up";
import { CLINIC_NAME, DOCTOR_NAME } from "@/lib/ui/clinic";
import { ClinicHeader } from "./ClinicHeader";
import { ClinicMenu } from "./ClinicMenu";
import { ConsultBar } from "./ConsultBar";
import { ConversationPanel } from "./ConversationPanel";
import { ParchiSheet } from "./ParchiSheet";
import { SafetyBanner } from "./SafetyBanner";

export function ClinicApp() {
  const session = useConsultSession();
  const { state, consult, actions, settings } = session;
  const [scanOpen, setScanOpen] = useState(false);
  // The command bar (Wispr Flow / typing) is on the main screen by default: the manual fallback when
  // the mic mishears. The menu's "Type instead" switch can still hide it.
  const [typeInstead, setTypeInstead] = useState(true);
  const parchiRef = useRef<HTMLElement>(null);

  const scrollToParchi = useCallback(() => {
    parchiRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, []);

  return (
    <>
      <AssistantCaption />
      <ClinicHeader
        stage={state.stage}
        consultStartedAt={state.consultStartedAt}
        micOn={session.micOn}
        onNextPatient={actions.newPatient}
        menu={
          <ClinicMenu
            muted={settings.muted}
            onMutedChange={settings.setMuted}
            autoPrint={settings.autoPrint}
            onAutoPrintChange={settings.setAutoPrint}
            cloudSpeechAvailable={session.sttAvailable}
            cloudSpeech={settings.geminiSpeech}
            onCloudSpeechChange={settings.setGeminiSpeech}
            noiseGateDb={settings.noiseGateDb}
            onNoiseGateChange={settings.setNoiseGateDb}
            typeInstead={typeInstead}
            onTypeInsteadChange={setTypeInstead}
          />
        }
      />
      <SafetyBanner
        state={state}
        onResolveFlag={actions.resolveFlag}
        onResolveFinding={actions.resolveFinding}
        onAppear={scrollToParchi}
      />

      <main className="mx-auto flex w-full max-w-[1400px] flex-1 flex-col gap-4 px-4 py-4 md:px-6">
        <ConsultBar session={session} />
        {typeInstead ? (
          <CommandBar onSubmit={actions.sendText} onLoadVisit={actions.loadVisitFromBar} />
        ) : null}

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[5fr_7fr] lg:items-start">
          <div className="order-2 min-w-0 lg:order-1">
            <ConversationPanel session={session} />
          </div>
          <div className="order-1 min-w-0 lg:order-2">
            <ParchiSheet ref={parchiRef} session={session} onScanVisit={() => setScanOpen(true)} />
          </div>
        </div>

        <CommitDrawer
          state={state}
          autoPrint={settings.autoPrint}
          onAutoPrintChange={settings.setAutoPrint}
          onPrint={() => window.print()}
          onReopen={actions.reopen}
          onNewPatient={actions.newPatient}
          record={consult.record}
          commitHash={consult.commitHash}
          verifyUrl={consult.verifyUrl}
          followUpCode={
            state.stage === "COMMITTED" ? followUpCodeFor(state, consult.commitHash) : ""
          }
          showGeneric={settings.showGeneric}
        />
      </main>

      <ScanVisitDialog
        open={scanOpen}
        onClose={() => setScanOpen(false)}
        onLoadVisit={actions.loadVisit}
        canLoad={actions.canLoadVisit()}
      />
      <PrintParchi
        state={state}
        clinicName={CLINIC_NAME}
        doctorName={DOCTOR_NAME}
        recordHash={consult.commitHash}
        verifyOrigin={consult.origin}
        showGeneric={settings.showGeneric}
      />
    </>
  );
}
