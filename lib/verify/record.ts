import type { ConsultRecord, VerifierResult } from "@/lib/contracts";
import { verifyRecord } from "@/lib/record/chain";

export interface RecordVerification {
  ok: boolean;
  badSeq: number | null;
  finalHash: string;
  events?: number;
}

/** Turns a `verifyRecord` outcome into a VerifierResult (sync; used by runVerifiers). */
export function recordResult(v: RecordVerification): VerifierResult {
  const ok = v.ok;
  return {
    name: "record",
    passed: ok ? 1 : 0,
    total: 1,
    checks: [
      {
        id: "record:chain",
        label:
          v.events !== undefined ? `Hash chain intact (${v.events} events)` : "Hash chain intact",
        ok,
        detail: ok
          ? `final hash ${v.finalHash.slice(0, 12)}`
          : v.badSeq !== null
            ? `tampered or broken at event ${v.badSeq}`
            : "record malformed or final hash mismatch",
      },
    ],
  };
}

/** Async wrapper: recompute the chain and report. */
export async function verifyRecordCheck(rec: ConsultRecord): Promise<VerifierResult> {
  const v = await verifyRecord(rec);
  return recordResult({ ...v, events: Array.isArray(rec?.events) ? rec.events.length : undefined });
}
