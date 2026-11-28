"use client";

import { useSyncExternalStore } from "react";

const subscribe = () => () => {};

function getSnapshot(): boolean {
  return "SpeechRecognition" in window || "webkitSpeechRecognition" in window;
}

/** True when the Web Speech API recognizer exists. Assumes true on the server to avoid a banner flash. */
export function useSpeechSupport(): boolean {
  return useSyncExternalStore(subscribe, getSnapshot, () => true);
}
