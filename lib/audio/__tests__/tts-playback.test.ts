import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Handler = () => void;

class FakeAudio {
  static instances: FakeAudio[] = [];
  static autoplay: "play" | "error" | "none" = "play";
  src = "";
  preload = "";
  duration = 1;
  playCalls = 0;
  paused = false;
  private handlers = new Map<string, Set<Handler>>();
  constructor() {
    FakeAudio.instances.push(this);
  }
  addEventListener(t: string, h: Handler) {
    (this.handlers.get(t) ?? this.handlers.set(t, new Set()).get(t)!).add(h);
  }
  removeEventListener(t: string, h: Handler) {
    this.handlers.get(t)?.delete(h);
  }
  emit(t: string) {
    [...(this.handlers.get(t) ?? [])].forEach((h) => h());
  }
  pause() {
    this.paused = true;
  }
  play() {
    this.playCalls++;
    if (FakeAudio.autoplay === "play") queueMicrotask(() => this.emit("playing"));
    if (FakeAudio.autoplay === "error") queueMicrotask(() => this.emit("error"));
    return Promise.resolve();
  }
}

class FakeUtterance {
  static last: FakeUtterance | null = null;
  lang = "";
  rate = 1;
  voice: unknown = null;
  onstart: Handler | null = null;
  onend: Handler | null = null;
  onerror: Handler | null = null;
  constructor(public text: string) {
    FakeUtterance.last = this;
  }
}

const synth = {
  speak: vi.fn<(u: FakeUtterance) => void>((u) => {
    queueMicrotask(() => {
      u.onstart?.();
      u.onend?.();
    });
  }),
  cancel: vi.fn<() => void>(),
  getVoices: vi.fn<() => { name: string; lang: string; localService: boolean }[]>(() => [
    { name: "Lekha", lang: "hi-IN", localService: true },
  ]),
  addEventListener: vi.fn<(type: string, listener: () => void) => void>(),
  removeEventListener: vi.fn<(type: string, listener: () => void) => void>(),
};

const AUDIO_BYTES = new Uint8Array(1024);
let apiResponse: () => Response;
const fetchMock = vi.fn<(input: string) => Promise<Response>>(async (input) => {
  if (String(input).startsWith("/audio/manifest.json")) return new Response("nf", { status: 404 });
  return apiResponse();
});

async function load() {
  vi.resetModules();
  return import("../tts");
}

const flush = () => new Promise((r) => setTimeout(r, 0));

beforeEach(() => {
  FakeAudio.instances = [];
  FakeAudio.autoplay = "play";
  FakeUtterance.last = null;
  synth.speak.mockClear();
  synth.cancel.mockClear();
  fetchMock.mockClear();
  apiResponse = () =>
    new Response(AUDIO_BYTES, { status: 200, headers: { "content-type": "audio/mpeg" } });
  vi.stubGlobal("window", { speechSynthesis: synth });
  vi.stubGlobal("Audio", FakeAudio);
  vi.stubGlobal("SpeechSynthesisUtterance", FakeUtterance);
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe("speak (workflow path)", () => {
  it("plays cloud audio, records a window, and never touches speechSynthesis", async () => {
    const tts = await load();
    const states: boolean[] = [];
    tts.subscribeSpeaking((v) => states.push(v));
    const t0 = performance.now();
    const p = tts.speak("hello doctor", "en-IN");
    await flush();
    const el = FakeAudio.instances[0]!;
    expect(el.src.startsWith("blob:")).toBe(true);
    expect(tts.isSpeechGuardActive()).toBe(true);
    el.emit("ended");
    await p;
    expect(states).toEqual([true, false]);
    expect(synth.speak).not.toHaveBeenCalled();
    expect(tts.overlapsSpeech(t0, performance.now())).toBe(true);
    expect(tts.overlapsSpeech(t0 - 5000, t0 - 1)).toBe(false); // window starts at real play, not earlier
    const first = String(
      fetchMock.mock.calls.find((c) => String(c[0]).startsWith("/api/tts"))?.[0],
    );
    expect(first).toContain("/api/tts?");
    expect(first).toContain("l=en-IN");
  });

  it("falls back to speechSynthesis on 204, with a window recorded for the utterance", async () => {
    apiResponse = () => new Response(null, { status: 204 });
    const tts = await load();
    const states: boolean[] = [];
    tts.subscribeSpeaking((v) => states.push(v));
    await tts.speak("namaste", "hi-IN");
    expect(FakeAudio.instances).toHaveLength(0);
    expect(synth.speak).toHaveBeenCalledTimes(1);
    expect(FakeUtterance.last?.text).toBe("namaste");
    expect(states).toEqual([true, false]);
    expect(tts.isSpeechGuardActive()).toBe(true); // echo tail after the utterance
  });

  it("falls back when the audio element errors before playing, without recording a bogus window", async () => {
    FakeAudio.autoplay = "error";
    const tts = await load();
    const states: boolean[] = [];
    tts.subscribeSpeaking((v) => states.push(v));
    const t0 = performance.now();
    await tts.speak("decode me", "en-IN");
    expect(FakeAudio.instances).toHaveLength(1);
    expect(synth.speak).toHaveBeenCalledTimes(1);
    // the guard stays up across the audio attempt and the browser fallback (one window)
    expect(states).toEqual([true, false]);
    // only the utterance recorded a window; it starts after t0
    expect(tts.overlapsSpeech(t0 - 5000, t0 - 1)).toBe(false);
  });

  it("falls back on a network error and then skips the API during backoff", async () => {
    fetchMock.mockImplementationOnce(async () => new Response("nf", { status: 404 })); // manifest
    fetchMock.mockImplementationOnce(async () => {
      throw new TypeError("offline");
    });
    const tts = await load();
    await tts.speak("one", "en-IN");
    expect(synth.speak).toHaveBeenCalledTimes(1);
    const apiCalls = () =>
      fetchMock.mock.calls.filter((c) => String(c[0]).startsWith("/api/tts")).length;
    expect(apiCalls()).toBe(1);
    await tts.speak("two", "en-IN");
    expect(apiCalls()).toBe(1); // backed off
    expect(synth.speak).toHaveBeenCalledTimes(2);
  });

  it("a second assistant speak queues behind the first (never cuts it) and records one window", async () => {
    const tts = await load();
    const first = tts.speak("first line", "en-IN");
    await flush();
    const el1 = FakeAudio.instances[0]!;
    const second = tts.speak("second line", "en-IN");
    await flush();
    expect(el1.paused).toBe(false);
    expect(FakeAudio.instances).toHaveLength(1);
    el1.emit("ended");
    await first;
    await flush();
    expect(FakeAudio.instances).toHaveLength(2);
    FakeAudio.instances[1]!.emit("ended");
    await second;
    expect(tts.overlapsSpeech(performance.now())).toBe(true);
    expect(synth.speak).not.toHaveBeenCalled();
  });

  it("cancelSpeech while fetching keeps everything silent", async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    fetchMock.mockImplementationOnce(async () => new Response("nf", { status: 404 }));
    fetchMock.mockImplementationOnce(async () => {
      await gate;
      return new Response(AUDIO_BYTES, { status: 200, headers: { "content-type": "audio/mpeg" } });
    });
    const tts = await load();
    const p = tts.speak("late", "en-IN");
    await flush();
    tts.cancelSpeech();
    release();
    await p;
    expect(FakeAudio.instances).toHaveLength(0);
    expect(synth.speak).not.toHaveBeenCalled();
  });
});

describe("playTtsInGesture", () => {
  it("sets src and calls play() synchronously (API url when not prewarmed)", async () => {
    const tts = await load();
    const el = tts.playTtsInGesture({
      text: "Listen to this",
      lang: "hi-IN",
    }) as unknown as FakeAudio;
    expect(el.playCalls).toBe(1); // before any await
    expect(el.src).toContain("/api/tts?");
    expect(el.src).toContain("l=hi-IN");
    el.emit("ended");
    await flush();
    expect(synth.speak).not.toHaveBeenCalled();
  });

  it("uses the static mp3 when the manifest has the phrase", async () => {
    const { ttsCacheKey } = await import("../tts-key");
    const req = { text: "Parchi ready for review.", lang: "en-IN" as const };
    const key = ttsCacheKey({ ...req, voice: "Shivani" });
    fetchMock.mockImplementationOnce(async () =>
      Response.json({ [key]: { lang: "en-IN", voice: "Shivani", text: req.text } }),
    );
    const tts = await load();
    await flush();
    const el = tts.playTtsInGesture(req) as unknown as FakeAudio;
    expect(el.src).toBe(`/audio/${key}.mp3`);
  });

  it("falls back silently to speechSynthesis when the element errors", async () => {
    FakeAudio.autoplay = "error";
    const tts = await load();
    tts.playTtsInGesture({ text: "listen", lang: "en-IN" });
    await flush();
    await flush();
    expect(synth.speak).toHaveBeenCalledTimes(1);
    expect(FakeUtterance.last?.text).toBe("listen");
  });
});
