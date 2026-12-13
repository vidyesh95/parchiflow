import type { WorkflowState } from "@/lib/workflow/types";

export function createInitialState(): WorkflowState {
  return {
    stage: "IDLE",
    consultStartedAt: null,
    committedAt: null,
    patient: {
      // Matches the "Adult 34M" patient-context preset, so the switcher starts with a selection.
      // No default weight: a child set by age alone must not inherit an adult's.
      name: "Rahul Deshmukh",
      age: 34,
      sex: "M",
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
    advice: [],
    previousVisit: null,
    countdownDeadline: null,
    frozenRemainingMs: null,
    detectedLangs: [],
    engine: "local",
    geminiUses: 0,
    geminiModel: null,
    lastCommand: null,
    askedKeys: [],
    announcedFlagIds: [],
    findings: [],
    announcedFindingIds: [],
    askedFindingId: null,
    removedMolecules: [],
    simulatedConsult: false,
    askedAt: null,
    askedEffectId: null,
    answerFallbackAt: null,
    answerOpenAt: null,
    reminded: false,
    effects: [],
  };
}
