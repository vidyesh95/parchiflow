import type { ConsultRecord, RecordEvent } from "@/lib/contracts";
import { canonicalJson } from "./canonical";
import { sha256Hex } from "./sha256";

export type NewRecordEvent = Pick<RecordEvent, "type" | "source" | "data" | "at">;

export interface Chain {
  readonly consultId: string;
  readonly startedAt: number;
  /** Append-only; only appendEvents pushes to it. */
  readonly events: RecordEvent[];
  /** Serialises appends so seq stays contiguous and hashes chain correctly. */
  tail: Promise<unknown>;
}

export function genesisInput(consultId: string): string {
  return `parchiflow:v1:${consultId}`;
}

export function genesisHash(consultId: string): Promise<string> {
  return sha256Hex(genesisInput(consultId));
}

/** The part of an event that is hashed: everything except prevHash / hash. */
function hashBody(e: Pick<RecordEvent, "seq" | "at" | "type" | "source" | "data">): string {
  return canonicalJson({ seq: e.seq, at: e.at, type: e.type, source: e.source, data: e.data });
}

export function createChain(consultId: string, startedAt: number): Chain {
  return { consultId, startedAt, events: [], tail: Promise.resolve() };
}

/** Immutable snapshot of the chain so far. */
export async function snapshot(chain: Chain): Promise<ConsultRecord> {
  const last = chain.events[chain.events.length - 1];
  return {
    v: 1,
    consultId: chain.consultId,
    startedAt: chain.startedAt,
    events: chain.events.slice(),
    finalHash: last ? last.hash : await genesisHash(chain.consultId),
  };
}

/**
 * Appends events in call order (serialised: concurrent calls queue). Resolves
 * with a snapshot taken right after this call's events were added.
 */
export function appendEvents(chain: Chain, events: NewRecordEvent[]): Promise<ConsultRecord> {
  const run = async (): Promise<ConsultRecord> => {
    for (const ev of events) {
      const prev = chain.events[chain.events.length - 1];
      const prevHash = prev ? prev.hash : await genesisHash(chain.consultId);
      const body = {
        seq: chain.events.length,
        at: ev.at,
        type: ev.type,
        source: ev.source,
        data: ev.data,
      };
      const hash = await sha256Hex(prevHash + hashBody(body));
      chain.events.push({ ...body, prevHash, hash });
    }
    return snapshot(chain);
  };
  const result = chain.tail.then(run, run);
  chain.tail = result.catch(() => undefined);
  return result;
}

export interface VerifyResult {
  ok: boolean;
  /** seq of the first event that fails; null when every event is fine (or the record is malformed as a whole). */
  badSeq: number | null;
  /** Recomputed hash of the last event (genesis hash for an empty record). */
  finalHash: string;
}

/** Recomputes the whole chain. Never throws. */
export async function verifyRecord(rec: ConsultRecord): Promise<VerifyResult> {
  let finalHash = "";
  let index = -1;
  try {
    if (!rec || rec.v !== 1 || typeof rec.consultId !== "string" || !Array.isArray(rec.events)) {
      return { ok: false, badSeq: null, finalHash };
    }
    let expectedPrev = await genesisHash(rec.consultId);
    finalHash = expectedPrev;
    for (index = 0; index < rec.events.length; index++) {
      const e = rec.events[index]!;
      if (e.seq !== index || e.prevHash !== expectedPrev)
        return { ok: false, badSeq: index, finalHash };
      const hash = await sha256Hex(expectedPrev + hashBody(e));
      if (hash !== e.hash) return { ok: false, badSeq: index, finalHash };
      expectedPrev = hash;
      finalHash = hash;
    }
    return { ok: rec.finalHash === finalHash, badSeq: null, finalHash };
  } catch {
    // canonicalJson rejects malformed data (e.g. NaN): that event is the bad one.
    return { ok: false, badSeq: index >= 0 ? index : null, finalHash };
  }
}
