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
      // Forget the reading, so re-enabling never renders against a stale clock (e.g. a countdown
      // pill computing "Review in 70s" from the previous countdown's last tick).
      setNow(null);
    };
  }, [intervalMs, enabled]);

  return enabled ? now : null;
}
