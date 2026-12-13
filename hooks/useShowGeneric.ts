"use client";

import { useCallback, useEffect, useState } from "react";

export const SHOW_GENERIC_KEY = "parchiflow.showGeneric";

/**
 * Doctor-controlled Jan Aushadhi (generic) visibility. Defaults OFF; persisted in
 * localStorage. Reads storage in an effect so SSR and first render stay consistent.
 */
export function useShowGeneric(): [boolean, (on: boolean) => void] {
  const [showGeneric, setShowGenericState] = useState(false);

  useEffect(() => {
    try {
      // oxlint-disable-next-line react/set-state-in-effect -- reads localStorage after mount so SSR and first render stay consistent
      setShowGenericState(window.localStorage.getItem(SHOW_GENERIC_KEY) === "1");
    } catch {
      /* storage unavailable: keep default OFF */
    }
  }, []);

  const setShowGeneric = useCallback((on: boolean) => {
    setShowGenericState(on);
    try {
      window.localStorage.setItem(SHOW_GENERIC_KEY, on ? "1" : "0");
    } catch {
      /* storage unavailable: in-memory only */
    }
  }, []);

  return [showGeneric, setShowGeneric];
}
