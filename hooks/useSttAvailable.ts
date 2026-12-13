"use client";

import { useEffect, useState } from "react";

/**
 * Whether the server can mint Gemini speech tokens (`/api/health` → `stt`). False until known and
 * on any failure, so the mic starts on Chrome Web Speech unless Gemini speech is really there.
 */
export function useSttAvailable(): boolean {
  const [available, setAvailable] = useState(false);
  useEffect(() => {
    let cancelled = false;
    fetch("/api/health")
      .then((r) => (r.ok ? r.json() : null))
      // oxlint-disable-next-line promise/always-return -- side-effect handler; the chain ends in .catch
      .then((j: { stt?: boolean } | null) => {
        if (!cancelled) setAvailable(j?.stt === true);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);
  return available;
}
