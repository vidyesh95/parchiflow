import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRecognizer } from "../speech-recognition";

type Handler<T> = ((e: T) => void) | null;

class FakeRecognition {
  static instances: FakeRecognition[] = [];
  lang = "";
  continuous = false;
  interimResults = false;
  maxAlternatives = 1;
  onstart: (() => void) | null = null;
  onend: (() => void) | null = null;
  onerror: Handler<{ error: string }> = null;
  onresult: Handler<{
    resultIndex: number;
    results: { length: number; [i: number]: unknown };
  }> = null;
  aborted = false;
  stopped = false;

  constructor() {
    FakeRecognition.instances.push(this);
  }
  start() {
    this.onstart?.();
  }
  stop() {
    this.stopped = true;
  }
  abort() {
    this.aborted = true;
  }
  emit(text: string, isFinal: boolean) {
    this.onresult?.({
      resultIndex: 0,
      results: { length: 1, 0: { length: 1, isFinal, 0: { transcript: text, confidence: 0.9 } } },
    });
  }
}

const inst = () => FakeRecognition.instances[FakeRecognition.instances.length - 1]!;

function setup() {
  const onInterim = vi.fn<(text: string) => void>();
  const onFinal = vi.fn<(text: string, confidence: number) => void>();
  const rec = createRecognizer({
    lang: "en-IN",
    onInterim,
    onFinal,
    onError: vi.fn<(code: string) => void>(),
  });
  rec.start();
  return { rec, onInterim, onFinal };
}

describe("speech recognizer pending-interim flush", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    FakeRecognition.instances = [];
    vi.stubGlobal("window", { SpeechRecognition: FakeRecognition });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("flushes pending interim once when the session ends", () => {
    const { onFinal } = setup();
    inst().emit("Syrup Ambrodil 5 ml", false);
    inst().onend?.();
    expect(onFinal).toHaveBeenCalledTimes(1);
    expect(onFinal).toHaveBeenCalledWith("Syrup Ambrodil 5 ml", 0.5);
  });

  it("does not flush when a final arrived for the interim", () => {
    const { onFinal } = setup();
    inst().emit("Tab Dolo", false);
    inst().emit("Tab Dolo 650", true);
    inst().onend?.();
    expect(onFinal).toHaveBeenCalledTimes(1);
    expect(onFinal).toHaveBeenCalledWith("Tab Dolo 650", 0.9);
  });

  it("flushes before abort() on a language change", () => {
    const { rec, onFinal } = setup();
    const first = inst();
    first.emit("Syrup Ambrodil", false);
    rec.setLang("mr-IN");
    expect(onFinal).toHaveBeenCalledWith("Syrup Ambrodil", 0.5);
    expect(first.aborted).toBe(true);
    first.onend?.();
    // already flushed: onend must not emit it twice
    expect(onFinal).toHaveBeenCalledTimes(1);
  });

  it("flushes before stop() and ignores the late final", () => {
    const { rec, onFinal } = setup();
    const first = inst();
    first.emit("Cap Pan-D 40", false);
    rec.stop();
    expect(onFinal).toHaveBeenCalledWith("Cap Pan-D 40", 0.5);
    expect(first.stopped).toBe(true);
    first.emit("Cap Pan-D 40", true);
    first.onend?.();
    expect(onFinal).toHaveBeenCalledTimes(1);
  });

  it("restarts after a short backoff", () => {
    setup();
    inst().onend?.();
    expect(FakeRecognition.instances).toHaveLength(1);
    vi.advanceTimersByTime(60);
    expect(FakeRecognition.instances).toHaveLength(2);
  });
});
