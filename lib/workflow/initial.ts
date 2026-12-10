import type { WorkflowState } from "@/lib/workflow/types";

export function createInitialState(): WorkflowState {
  return {
    stage: "IDLE",
    consultStartedAt: null,
    committedAt: null,
    patient: {
      name: "Rahul Deshmukh",
      age: null,
      sex: null,
      abhaId: "91-1234-5678-9012",
      phone: "+91 90000 00001",
      // Auto mode: stays English until the first non-English utterance locks it.
      lang: "en-IN",
    },
    patientLangSource: "auto",
    patientLangLocked: false,
    transcript: [],
    interim: "",
    filteredLog: [],
    symptoms: [],
    nudges: [],
    differentials: [],
    diagnosis: null,
    rows: [],
    labs: [],
    countdownDeadline: null,
    frozenRemainingMs: null,
    detectedLangs: [],
    engine: "local",
    lastCommand: null,
    askedKeys: [],
    announcedFlagIds: [],
    findings: [],
    announcedFindingIds: [],
    effects: [],
  };
}
