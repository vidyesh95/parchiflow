import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SpeechEvent } from "@/lib/contracts";

type Handler = () => void;

class FakeAudio {
  static instances: FakeAudio[] = [];
  static autoplay: "play" | "none" = "play";
  src = "";
  preload = "";
  duration = 1;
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
    if (FakeAudio.autoplay === "play") queueMicrotask(() => this.emit("playing"));
    return Promise.resolve();
  }
}

class FakeUtterance {
  static last: FakeUtterance | null = null;
  lang = "";
  rate = 1;
  pitch = 1;
  voice: { name: string; lang: string } | null = null;
  onstart: Handler | null = null;
  onend: Handler | null = null;
  onerror: Handler | null = null;
  constructor(public text: string) {
    FakeUtterance.last = this;
  }
}

let synthAutoEnd = true;
const synth = {
  speak: vi.fn<(u: FakeUtterance) => void>((u) => {
    if (!synthAutoEnd) return;
    queueMicrotask(() => {
      u.onstart?.();
      u.onend?.();
    });
  }),
  cancel: vi.fn<() => void>(),
  getVoices: vi.fn<() => { name: string; lang: string; localService: boolean }[]>(() => [
    { name: "Lekha", lang: "hi-IN", localService: true },
    { name: "Samantha", lang: "en-GB", localService: true },
    { name: "Daniel", lang: "en-GB", localService: true },
  ]),
  addEventListener: vi.fn<(type: string, listener: () => void) => void>(),
  removeEventListener: vi.fn<(type: string, listener: () => void) => void>(),
};

const AUDIO = new Uint8Array(1024);
const audioRes = () =>
  new Response(AUDIO, { status: 200, headers: { "content-type": "audio/mpeg" } });
let apiHang = false;
const defaultFetch = (input: string, init?: { signal?: AbortSignal }): Promise<Response> => {
  const u = String(input);
  if (u.startsWith("/audio/manifest.json"))
    return Promise.resolve(new Response("nf", { status: 404 }));
  if (apiHang) {
    return new Promise<Response>((_, reject) => {
      init?.signal?.addEventListener("abort", () =>
        reject(Object.assign(new Error("aborted"), { name: "AbortError" })),
      );
    });
  }
  return Promise.resolve(audioRes());
};
const fetchMock = vi.fn<typeof defaultFetch>(defaultFetch);
const apiTexts = () =>
  fetchMock.mock.calls
    .map((c) => String(c[0]))
    .filter((u) => u.startsWith("/api/tts"))
    .map((u) => new URL(u, "http://x").searchParams.get("t"));

async function load() {
  vi.resetModules();
  return import("../tts");
}
const flush = () => new Promise((r) => setTimeout(r, 0));

beforeEach(() => {
  FakeAudio.instances = [];
  FakeAudio.autoplay = "play";
  FakeUtterance.last = null;
  synthAutoEnd = true;
  apiHang = false;
  synth.speak.mockClear();
  synth.cancel.mockClear();
  fetchMock.mockReset();
  fetchMock.mockImplementation(defaultFetch);
  vi.stubGlobal("window", { speechSynthesis: synth });
  vi.stubGlobal("Audio", FakeAudio);
  vi.stubGlobal("SpeechSynthesisUtterance", FakeUtterance);
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("assistant / line scheduling", () => {
  it("raises the guard synchronously at enqueue, before any fetch resolves", async () => {
    const tts = await load();
    const p = tts.speak("Confirm medicine?", "en-IN");
    expect(tts.isSpeechGuardActive()).toBe(true);
    await flush();
    FakeAudio.instances[0]!.emit("ended");
    await p;
  });

  it("a line never cuts an assistant prompt and waits for it", async () => {
    const tts = await load();
    const a = tts.speak("assistant prompt", "en-IN", { priority: "assistant", role: "assistant" });
    await flush();
    const el1 = FakeAudio.instances[0]!;
    const l = tts.speak("doctor line", "en-IN", { priority: "line", role: "doctor" });
    await flush();
    expect(el1.paused).toBe(false);
    expect(FakeAudio.instances).toHaveLength(1);
    el1.emit("ended");
    await a;
    await flush();
    expect(FakeAudio.instances).toHaveLength(2); // line started only after the assistant ended
    FakeAudio.instances[1]!.emit("ended");
    await l;
    expect(apiTexts()).toEqual(["assistant prompt", "doctor line"]);
  });

  it("a newer line replaces a pending/playing line, never an assistant item", async () => {
    const tts = await load();
    const l1 = tts.speak("line one", "en-IN", { priority: "line", role: "doctor" });
    await flush();
    const el1 = FakeAudio.instances[0]!;
    const l2 = tts.speak("line two", "en-IN", { priority: "line", role: "doctor" });
    await l1;
    expect(el1.paused).toBe(true);
    await flush();
    FakeAudio.instances[1]!.emit("ended");
    await l2;
    expect(apiTexts()).toEqual(["line one", "line two"]);
  });

  it("plays assistant items FIFO", async () => {
    const tts = await load();
    const done: string[] = [];
    const ps = ["one", "two", "three"].map((t) => tts.speak(t, "en-IN").then(() => done.push(t)));
    for (let i = 0; i < 3; i++) {
      await flush();
      FakeAudio.instances[i]!.emit("ended");
    }
    await Promise.all(ps);
    expect(done).toEqual(["one", "two", "three"]);
    expect(apiTexts()).toEqual(["one", "two", "three"]);
  });

  it("dedupes an identical prompt already queued; both callers resolve", async () => {
    const tts = await load();
    const p0 = tts.speak("first", "en-IN");
    await flush();
    const p1 = tts.speak("same prompt", "en-IN", { id: "e1" });
    const p2 = tts.speak("same  prompt", "en-IN", { id: "e2" });
    for (let i = 0; i < 2; i++) {
      await flush();
      FakeAudio.instances[i]!.emit("ended");
    }
    await Promise.all([p0, p1, p2]);
    await flush();
    expect(apiTexts()).toEqual(["first", "same prompt"]);
  });

  it("caps the assistant queue at 4, dropping the oldest non-playing item", async () => {
    const tts = await load();
    const results: Record<string, boolean> = {};
    const ps = ["a", "b", "c", "d", "e", "f"].map((t) =>
      tts.speakDetailed(t, "en-IN").then((r) => (results[t] = r.completed)),
    );
    for (let i = 0; i < 4; i++) {
      await flush();
      FakeAudio.instances[i]?.emit("ended");
    }
    await Promise.all(ps);
    expect(apiTexts()).toEqual(["a", "d", "e", "f"]); // b, c dropped
    expect(results).toMatchObject({ a: true, b: false, c: false, d: true, e: true, f: true });
  });

  it("whenAssistantIdle resolves immediately when idle and after the queue drains", async () => {
    const tts = await load();
    await tts.whenAssistantIdle();
    const p = tts.speak("prompt", "en-IN");
    let idle = false;
    void tts.whenAssistantIdle().then(() => (idle = true));
    await flush();
    expect(idle).toBe(false);
    FakeAudio.instances[0]!.emit("ended");
    await p;
    await flush();
    expect(idle).toBe(true);
  });

  it("emits SpeechEvents with the effect id and role; cancelSpeech clears both channels", async () => {
    const tts = await load();
    const events: SpeechEvent[] = [];
    const off = tts.subscribeSpeech((e) => events.push(e));
    const a = tts.speak("prompt", "en-IN", { id: "fx1" });
    await flush();
    FakeAudio.instances[0]!.emit("ended");
    await a;
    expect(events).toEqual([
      { role: "assistant", text: "prompt", id: "fx1", phase: "start", completed: undefined },
      { role: "assistant", text: "prompt", id: "fx1", phase: "end", completed: true },
    ]);
    off();

    const x = tts.speak("long one", "en-IN");
    const y = tts.speak("queued one", "en-IN");
    const l = tts.speak("a line", "en-IN", { priority: "line", role: "doctor" });
    await flush();
    tts.cancelSpeech();
    await Promise.all([x, y, l]);
    await tts.whenAssistantIdle();
    expect(tts.isAudioPlaying()).toBe(false);
  });

  it("muted effects can emit a synthetic end", async () => {
    const tts = await load();
    const events: SpeechEvent[] = [];
    tts.subscribeSpeech((e) => events.push(e));
    tts.emitSyntheticSpeechEnd({ text: "x", id: "m1" });
    expect(events).toEqual([
      { role: "assistant", text: "x", id: "m1", phase: "end", completed: false },
    ]);
  });
});

describe("failsafe", () => {
  it("force-resolves an audio element whose ended never fires (completed=false)", async () => {
    vi.useFakeTimers();
    const tts = await load();
    const events: SpeechEvent[] = [];
    tts.subscribeSpeech((e) => events.push(e));
    let done = false;
    void tts.speak("stuck audio", "en-IN", { id: "s1" }).then(() => (done = true));
    await vi.advanceTimersByTimeAsync(100);
    expect(FakeAudio.instances).toHaveLength(1); // playing, never ends
    expect(done).toBe(false);
    await vi.advanceTimersByTimeAsync(4100);
    expect(done).toBe(true);
    expect(events.at(-1)).toMatchObject({ phase: "end", id: "s1", completed: false });
    let idle = false;
    void tts.whenAssistantIdle().then(() => (idle = true));
    await vi.advanceTimersByTimeAsync(0);
    expect(idle).toBe(true);
  });

  it("force-resolves a browser utterance whose onend never fires and advances the queue", async () => {
    vi.useFakeTimers();
    fetchMock.mockImplementation((input: string) =>
      Promise.resolve(
        String(input).startsWith("/audio/manifest")
          ? new Response("nf", { status: 404 })
          : new Response(null, { status: 204 }),
      ),
    );
    synthAutoEnd = false;
    const tts = await load();
    const text = "x".repeat(100); // failsafe = max(4000, 9000) = 9000
    let first = false;
    let second = false;
    void tts.speak(text, "en-IN").then(() => (first = true));
    void tts.speak("next prompt", "en-IN").then(() => (second = true));
    await vi.advanceTimersByTimeAsync(8000);
    expect(first).toBe(false);
    await vi.advanceTimersByTimeAsync(1200);
    expect(first).toBe(true);
    expect(synth.cancel).toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(5000); // second utterance also never ends -> failsafe 4000
    expect(second).toBe(true);
    let idle = false;
    void tts.whenAssistantIdle().then(() => (idle = true));
    await vi.advanceTimersByTimeAsync(0);
    expect(idle).toBe(true);
  });
});

describe("assistant cloud timeout (2500 ms)", () => {
  it("aborts a slow /api/tts call and speaks with the assistant's en-GB browser voice", async () => {
    vi.useFakeTimers();
    apiHang = true;
    const tts = await load();
    let done = false;
    void tts.speak("Doctor, confirm Dolo 650?", "en-IN").then(() => (done = true));
    await vi.advanceTimersByTimeAsync(2400);
    expect(synth.speak).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(200);
    expect(synth.speak).toHaveBeenCalledTimes(1);
    const u = FakeUtterance.last!;
    expect(u.voice?.name).toBe("Daniel"); // nameHints order: Daniel first
    expect(u.pitch).toBe(0.9);
    expect(FakeAudio.instances).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(10);
    expect(done).toBe(true);
    // slowness is not an outage: the next assistant prompt tries the cloud again
    const before = apiTexts().length;
    void tts.speak("Another prompt", "en-IN");
    await vi.advanceTimersByTimeAsync(10);
    expect(apiTexts().length).toBe(before + 1);
  });

  it("a prewarmed manifest hit is not subject to the short timeout", async () => {
    const { ttsCacheKey } = await import("../tts-key");
    const key = ttsCacheKey({ text: "Parchi ready.", lang: "en-IN", role: "assistant" });
    fetchMock.mockImplementation((input: string) => {
      const u = String(input);
      if (u.startsWith("/audio/manifest"))
        return Promise.resolve(
          Response.json({ [key]: { lang: "en-IN", voice: "x", text: "Parchi ready." } }),
        );
      return new Promise<Response>((resolve) => setTimeout(() => resolve(audioRes()), 3500));
    });
    vi.useFakeTimers();
    const tts = await load();
    void tts.speak("Parchi ready.", "en-IN");
    await vi.advanceTimersByTimeAsync(3600);
    expect(FakeAudio.instances).toHaveLength(1);
    expect(synth.speak).not.toHaveBeenCalled();
  });
});

const v = (name: string, lang: string) =>
  ({ name, lang, localService: true }) as SpeechSynthesisVoice;

describe("pickRoleVoice", () => {
  it("uses nameHints in order for the role's language", async () => {
    const tts = await load();
    const voices = [v("Samantha", "en-GB"), v("Arthur", "en-GB"), v("Daniel", "en-GB")];
    expect(tts.pickRoleVoice(voices, "en-IN", "assistant")?.name).toBe("Daniel");
  });
  it("Male does not match inside Female", async () => {
    const tts = await load();
    const voices = [v("Google UK English Female", "en-IN"), v("Google UK English Male", "en-IN")];
    expect(tts.pickRoleVoice(voices, "en-IN", "doctor")?.name).toBe("Google UK English Male");
  });
  it("ignores the role language when the text is in another language", async () => {
    const tts = await load();
    const voices = [v("Daniel", "en-GB"), v("Lekha", "hi-IN")];
    expect(tts.pickRoleVoice(voices, "hi-IN", "assistant")?.name).toBe("Lekha");
  });
});
