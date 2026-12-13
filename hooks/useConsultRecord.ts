"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { ConsultRecord } from "@/lib/contracts";
import type { WorkflowAction, WorkflowState } from "@/lib/workflow/types";
import { appendEvents, createChain, type Chain } from "@/lib/record/chain";
import { deriveRecordEvents } from "@/lib/record/derive";
import { encodeRecordFragment } from "@/lib/record/share";
import { saveRecord } from "@/lib/record/store";

const PERSIST_DEBOUNCE_MS = 300;

function randomId6(): string {
  const alphabet = "abcdefghijklmnopqrstuvwxyz0123456789";
  const bytes = new Uint8Array(6);
  if (typeof crypto !== "undefined" && crypto.getRandomValues) crypto.getRandomValues(bytes);
  else for (let i = 0; i < 6; i++) bytes[i] = Math.floor(Math.random() * 256);
  return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join("");
}

export interface ConsultRecordApi {
  record: ConsultRecord | null;
  /** Hash of the last event so far. */
  finalHash: string | null;
  /** Hash of the most recent `committed` event: the one printed on the parchi. Null before commit. */
  commitHash: string | null;
  /** `${origin}/verify#r=<fragment>`; null until a record exists. */
  verifyUrl: string | null;
  /** `window.location.origin` (empty during SSR). */
  origin: string;
  /** Pass as `useVoiceWorkflow({ onTransition })`. Stable identity. */
  onTransition: (action: WorkflowAction, prev: WorkflowState, next: WorkflowState) => void;
}

export function useConsultRecord(): ConsultRecordApi {
  const [record, setRecord] = useState<ConsultRecord | null>(null);
  const [verifyUrl, setVerifyUrl] = useState<string | null>(null);
  const [origin, setOrigin] = useState("");

  const chainRef = useRef<Chain | null>(null);
  const latestRef = useRef<ConsultRecord | null>(null);
  const persistTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect -- client-only origin read after mount keeps SSR and first render consistent
    setOrigin(window.location.origin);
  }, []);

  const persistNow = useCallback(() => {
    if (persistTimer.current) clearTimeout(persistTimer.current);
    persistTimer.current = null;
    const rec = latestRef.current;
    if (rec) void saveRecord(rec).catch(() => undefined);
  }, []);

  useEffect(
    () => () => {
      // flush a pending debounced save on unmount
      if (persistTimer.current) persistNow();
    },
    [persistNow],
  );

  const onTransition = useCallback(
    (action: WorkflowAction, prev: WorkflowState, next: WorkflowState) => {
      try {
        const events = deriveRecordEvents(action, prev, next, Date.now());
        if (events.length === 0) return;

        if (events[0]!.type === "consult_started") {
          const startedAt = next.consultStartedAt ?? events[0]!.at;
          chainRef.current = createChain(`${startedAt}-${randomId6()}`, startedAt);
        }
        const chain = chainRef.current;
        if (!chain) return; // no consult yet: nothing to record
        const committed = events.some((e) => e.type === "committed");

        void appendEvents(chain, events)
          // oxlint-disable-next-line promise/always-return -- side-effect handler; the chain ends in .catch and the value is unused
          .then((rec) => {
            if (chainRef.current !== chain) return; // a newer consult took over
            latestRef.current = rec;
            setRecord(rec);
            if (committed) persistNow();
            else {
              if (persistTimer.current) clearTimeout(persistTimer.current);
              persistTimer.current = setTimeout(persistNow, PERSIST_DEBOUNCE_MS);
            }
          })
          .catch(() => undefined);
      } catch {
        // recording must never break the consult
      }
    },
    [persistNow],
  );

  // Share link follows the record. Cancelled when a newer record arrives.
  useEffect(() => {
    if (!record || !origin) {
      // oxlint-disable-next-line react/set-state-in-effect -- clears the derived share URL when the record is absent; intentional reset
      setVerifyUrl(null);
      return;
    }
    let cancelled = false;
    encodeRecordFragment(record)
      // oxlint-disable-next-line promise/always-return -- side-effect handler; the chain ends in .catch and the value is unused
      .then((frag) => {
        if (!cancelled) setVerifyUrl(`${origin}/verify#r=${frag}`);
      })
      .catch(() => {
        if (!cancelled) setVerifyUrl(null);
      });
    return () => {
      cancelled = true;
    };
  }, [record, origin]);

  const commitHash = record
    ? ([...record.events].toReversed().find((e) => e.type === "committed")?.hash ?? null)
    : null;

  return {
    record,
    finalHash: record?.finalHash ?? null,
    commitHash,
    verifyUrl,
    origin,
    onTransition,
  };
}
