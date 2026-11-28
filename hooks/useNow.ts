"use client";

import { useEffect, useState } from "react";

/**
 * Returns epoch ms, refreshed every `intervalMs` while `enabled`.
 * Returns null during prerender / before the first tick (never reads the clock in render).
 */
export function useNow(intervalMs: number, enabled: boolean): number | null {
  const [now, setNow] = useState<number | null>(null);

  useEffect(() => {
    if (!enabled) return;
    const tick = () => setNow(Date.now());
    const first = setTimeout(tick, 0);
    const id = setInterval(tick, intervalMs);
    return () => {
      clearTimeout(first);
      clearInterval(id);
    };
  }, [intervalMs, enabled]);

  return enabled ? now : null;
}
