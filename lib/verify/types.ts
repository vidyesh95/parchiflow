import type { SecondOpinionFinding } from "@/lib/contracts";
import type {
  Differential,
  LabTest,
  PatientInfo,
  PrescriptionRow,
  SymptomChip,
  TranscriptLine,
} from "@/lib/clinical/types";

/** Everything the verifiers need; a plain slice of the workflow state. */
export interface VerifyInput {
  transcript: TranscriptLine[];
  rows: PrescriptionRow[];
  labs: LabTest[];
  diagnosis: string | null;
  patient: Pick<PatientInfo, "age" | "allergies"> & { weightKg?: number | null };
  symptoms?: SymptomChip[];
  differentials?: Differential[];
  /** Already-resolved findings (accepted / overridden); matched to recomputed ones by id. */
  findings?: SecondOpinionFinding[];
  /** Result of `verifyRecord` (async), when the caller has a hash-chained record. */
  record?: { ok: boolean; badSeq: number | null; finalHash: string; events?: number };
}

/** Workflow-state shape accepted by `fromState` (structural; avoids importing the reducer). */
export interface VerifyStateLike {
  transcript: TranscriptLine[];
  rows: PrescriptionRow[];
  labs: LabTest[];
  diagnosis: string | null;
  patient: VerifyInput["patient"];
  symptoms?: SymptomChip[];
  differentials?: Differential[];
  findings?: SecondOpinionFinding[];
}
