import type { WorkflowState } from "@/lib/workflow/types";

export function createInitialState(): WorkflowState {
  return {
    stage: "IDLE",
    consultStartedAt: null,
    committedAt: null,
    patient: {
      name: "Walk-in patient",
      age: null,
      sex: null,
      abhaId: null,
      phone: null,
      lang: "hi-IN",
    },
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
    effects: [],
  };
}
