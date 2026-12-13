import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  createGeminiRecognizer,
  mapLanguageCode,
  type GeminiDeps,
  type MicSource,
  type SocketLike,
} from "@/lib/audio/gemini-recognizer";
import type { RecognizerErrorCode } from "@/lib/audio/speech-recognition";

class FakeWS implements SocketLike {
  static all: FakeWS[] = [];
  readyState = 0;
  sent: string[] = [];
  closed = false;
  onopen: SocketLike["onopen"] = null;
  onmessage: SocketLike["onmessage"] = null;
  onerror: SocketLike["onerror"] = null;
  onclose: SocketLike["onclose"] = null;
  constructor(public url: string) {
    FakeWS.all.push(this);
  }
  send(d: string) {
    this.sent.push(d);
  }
  close() {
    this.closed = true;
    this.readyState = 3;
  }
  open() {
    this.readyState = 1;
    this.onopen?.();
  }
  push(data: unknown) {
    this.onmessage?.({ data });
  }
  json(obj: unknown) {
    this.push(JSON.stringify(obj));
  }
  drop() {
    this.readyState = 3;
    this.onclose?.();
  }
  get parsed(): Record<string, unknown>[] {
    return this.sent.map((s) => JSON.parse(s));
  }
}

const SETUP = { model: "models/gemini-transcribe-live-1" };
const tokenOk = () => ({
  ok: true,
  json: async () => ({ ok: true, token: "tok/1", setup: SETUP }),
});
const msg = (text: string) =>
  JSON.stringify({ serverContent: { inputTranscription: { text, languageCode: "hi" } } });
const tick = () => new Promise((r) => setTimeout(r, 0));
const flush = async () => {
  for (let i = 0; i < 6; i++) await tick();
};

interface Harness {
  rec: ReturnType<typeof createGeminiRecognizer>;
  interim: string[];
  finals: [string, number, string | undefined][];
  errors: RecognizerErrorCode[];
  states: boolean[];
  chunk: (i16?: Int16Array) => void;
  mic: { closed: boolean };
  playing: { v: boolean };
  fetchMock: ReturnType<typeof vi.fn<() => Promise<ReturnType<typeof tokenOk>>>>;
  timers: { fn: () => void; ms: number; id: number; live: boolean }[];
  clock: { t: number };
}

function setup(over: Partial<GeminiDeps> = {}): Harness {
  const interim: string[] = [];
  const finals: Harness["finals"] = [];
  const errors: RecognizerErrorCode[] = [];
  const states: boolean[] = [];
  let cb: ((i16: Int16Array) => void) | null = null;
  const mic = { closed: false };
  const playing = { v: false };
  const timers: Harness["timers"] = [];
  const clock = { t: 1_000_000 };
  const fetchMock = vi.fn<() => Promise<ReturnType<typeof tokenOk>>>(async () => tokenOk());
  const source: MicSource = {
    onChunk: (f) => {
      cb = f;
    },
    close: () => {
      mic.closed = true;
    },
  };
  const rec = createGeminiRecognizer(
    {
      lang: "en-IN",
      onInterim: (t) => interim.push(t),
      onFinal: (t, c, l) => finals.push([t, c, l]),
      onError: (c) => errors.push(c),
      onStateChange: (r) => states.push(r),
    },
    {
      fetch: fetchMock as unknown as GeminiDeps["fetch"],
      WebSocket: FakeWS as unknown as GeminiDeps["WebSocket"],
      openMic: async () => source,
      isAudioPlaying: () => playing.v,
      now: () => clock.t,
      setTimeout: (fn, ms) => {
        const t = { fn, ms, id: timers.length, live: true };
        timers.push(t);
        return t.id;
      },
      clearTimeout: (id) => {
        const t = timers[id as number];
        if (t) t.live = false;
      },
      ...over,
    },
  );
  return {
    rec,
    interim,
    finals,
    errors,
    states,
    // Speech-level audio by default; the silence gate drops digital silence.
    chunk: (i16 = new Int16Array(1600).fill(8000)) => cb?.(i16),
    mic,
    playing,
    fetchMock,
    timers,
    clock,
  };
}

async function ready(h: Harness): Promise<FakeWS> {
  h.rec.start();
  await flush();
  const ws = FakeWS.all.at(-1)!;
  ws.open();
  ws.json({ setupComplete: {} });
  await flush();
  return ws;
}

beforeEach(() => {
  FakeWS.all = [];
});

describe("mapLanguageCode", () => {
  it("maps provider codes to LangCode", () => {
    expect(mapLanguageCode("hi")).toBe("hi-IN");
    expect(mapLanguageCode("mr")).toBe("mr-IN");
    expect(mapLanguageCode("en")).toBe("en-IN");
    expect(mapLanguageCode("bn")).toBeUndefined();
    expect(mapLanguageCode(undefined)).toBeUndefined();
  });
});

describe("createGeminiRecognizer", () => {
  it("connects with the token in the URL and sends setup on open", async () => {
    const h = setup();
    h.rec.start();
    await flush();
    const ws = FakeWS.all[0];
    expect(ws.url).toContain("BidiGenerateContentConstrained");
    expect(ws.url).toContain(`access_token=${encodeURIComponent("tok/1")}`);
    ws.open();
    expect(ws.parsed[0]).toEqual({ setup: SETUP });
    expect(h.states).toEqual([]);
    ws.json({ setupComplete: {} });
    await flush();
    expect(h.states).toEqual([true]);
  });

  it("delivers interim and final text with the mapped language", async () => {
    const h = setup();
    const ws = await ready(h);
    ws.json({ serverContent: { interimInputTranscription: { text: "tab dolo" } } });
    ws.json({
      serverContent: { inputTranscription: { text: "  Tab. Dolo 650 TDS।  ", languageCode: "mr" } },
    });
    ws.json({ serverContent: { inputTranscription: { text: "   ", languageCode: "hi" } } });
    await flush();
    expect(h.interim).toEqual(["tab dolo"]);
    expect(h.finals).toEqual([["Tab. Dolo 650 TDS।", 0.9, "mr-IN"]]);
  });

  it("parses Blob and ArrayBuffer frames", async () => {
    const h = setup();
    const ws = await ready(h);
    ws.push(new Blob([msg("one")]));
    ws.push(new TextEncoder().encode(msg("two")).buffer);
    await flush();
    expect(h.finals.map((f) => f[0])).toEqual(["one", "two"]);
    expect(h.finals[0][2]).toBe("hi-IN");
  });

  it("forwards mic chunks as base64 audio, but not while audio is playing", async () => {
    const h = setup();
    const ws = await ready(h);
    h.chunk(new Int16Array(1600));
    const audio = ws.parsed.filter((m) => "realtimeInput" in m);
    expect(audio).toHaveLength(1);
    const ri = audio[0].realtimeInput as { audio: { data: string; mimeType: string } };
    expect(ri.audio.mimeType).toBe("audio/pcm;rate=16000");
    expect(Buffer.from(ri.audio.data, "base64").length).toBe(3200);

    h.playing.v = true;
    h.chunk();
    h.chunk();
    expect(ws.parsed.filter((m) => "realtimeInput" in m)).toHaveLength(1);
    h.playing.v = false;
    h.chunk();
    expect(ws.parsed.filter((m) => "realtimeInput" in m)).toHaveLength(2);
  });

  it("does not send audio before setupComplete", async () => {
    const h = setup();
    h.rec.start();
    await flush();
    const ws = FakeWS.all[0];
    ws.open();
    h.chunk();
    expect(ws.parsed.filter((m) => "realtimeInput" in m)).toHaveLength(0);
  });

  it("reports network when the socket closes before any transcript", async () => {
    const h = setup();
    const ws = await ready(h);
    ws.drop();
    expect(h.errors).toEqual(["network"]);
    expect(h.mic.closed).toBe(true);
    expect(h.states).toEqual([true, false]);
  });

  it("reports network when the token route says not ok", async () => {
    const h = setup({
      fetch: (async () => ({
        ok: true,
        json: async () => ({ ok: false, reason: "unavailable" }),
      })) as unknown as GeminiDeps["fetch"],
    });
    h.rec.start();
    await flush();
    expect(h.errors).toEqual(["network"]);
    expect(FakeWS.all).toHaveLength(0);
    expect(h.mic.closed).toBe(true);
  });

  it("reports denied when the mic permission is refused", async () => {
    const h = setup({
      openMic: async () => {
        throw Object.assign(new Error("x"), { name: "NotAllowedError" });
      },
    });
    h.rec.start();
    await flush();
    expect(h.errors).toEqual(["denied"]);
    expect(FakeWS.all).toHaveLength(0);
  });

  it("reports network for other mic failures", async () => {
    const h = setup({
      openMic: async () => {
        throw new Error("no device");
      },
    });
    h.rec.start();
    await flush();
    expect(h.errors).toEqual(["network"]);
  });

  it("startup watchdog fires when setupComplete never arrives", async () => {
    const h = setup();
    h.rec.start();
    await flush();
    FakeWS.all[0].open();
    const wd = h.timers.find((t) => t.live && t.ms === 6000)!;
    expect(wd).toBeDefined();
    wd.fn();
    expect(h.errors).toEqual(["network"]);
    expect(FakeWS.all[0].closed).toBe(true);
  });

  it("stop() sends audioStreamEnd, closes everything and silences callbacks", async () => {
    const h = setup();
    const ws = await ready(h);
    h.rec.stop();
    expect(ws.parsed.at(-1)).toEqual({ realtimeInput: { audioStreamEnd: true } });
    expect(ws.closed).toBe(true);
    expect(h.mic.closed).toBe(true);
    expect(h.states).toEqual([true, false]);

    ws.json({ serverContent: { interimInputTranscription: { text: "late" } } });
    ws.drop();
    h.chunk();
    await flush();
    expect(h.interim).toEqual([]);
    expect(h.errors).toEqual([]);
    h.rec.stop();
    expect(h.states).toEqual([true, false]);
  });

  it("start() while running is a no-op", async () => {
    const h = setup();
    await ready(h);
    h.rec.start();
    await flush();
    expect(FakeWS.all).toHaveLength(1);
    expect(h.fetchMock).toHaveBeenCalledTimes(1);
  });

  it("reconnects with a new token on goAway, keeping the mic open", async () => {
    const h = setup();
    const ws1 = await ready(h);
    ws1.json({ serverContent: { interimInputTranscription: { text: "hello" } } });
    ws1.json({ goAway: { timeLeft: "5s" } });
    await flush();
    expect(h.fetchMock).toHaveBeenCalledTimes(2);
    const ws2 = FakeWS.all[1];
    ws2.open();
    ws2.json({ setupComplete: {} });
    await flush();
    expect(h.mic.closed).toBe(false);
    expect(h.errors).toEqual([]);
    h.chunk();
    expect(ws2.parsed.some((m) => "realtimeInput" in m)).toBe(true);
    expect(ws1.parsed.at(-1)).toEqual({ realtimeInput: { audioStreamEnd: true } });
  });

  it("reconnects after a close once a transcript has arrived", async () => {
    const h = setup();
    const ws1 = await ready(h);
    ws1.json({ serverContent: { inputTranscription: { text: "ok", languageCode: "en" } } });
    await flush();
    ws1.drop();
    await flush();
    expect(h.errors).toEqual([]);
    expect(FakeWS.all).toHaveLength(2);
  });

  it("reconnects at the 9 minute mark", async () => {
    const h = setup();
    await ready(h);
    h.timers.find((t) => t.live && t.ms === 9 * 60_000)!.fn();
    await flush();
    expect(FakeWS.all).toHaveLength(2);
  });

  it("gives up after 3 reconnects in a minute", async () => {
    const h = setup();
    let ws = await ready(h);
    ws.json({ serverContent: { interimInputTranscription: { text: "x" } } });
    await flush();
    for (let i = 0; i < 3; i++) {
      ws.drop();
      await flush();
      ws = FakeWS.all.at(-1)!;
      ws.open();
      ws.json({ setupComplete: {} });
      await flush();
    }
    expect(h.errors).toEqual([]);
    ws.drop();
    await flush();
    expect(h.errors).toEqual(["network"]);
  });

  it("never surfaces provider text", async () => {
    const h = setup();
    const ws = await ready(h);
    ws.onerror?.({ message: "SECRET provider detail" });
    expect(h.errors).toEqual(["network"]);
  });
});

const quiet = () => new Int16Array(1600);

describe("createGeminiRecognizer silence gate", () => {
  it("holds idle silence back, sends speech with its pre-roll, a hangover, then keep-alives", async () => {
    const h = setup();
    const ws = await ready(h);
    const sent = () =>
      ws.parsed.filter(
        (m) => "realtimeInput" in m && "audio" in (m.realtimeInput as Record<string, unknown>),
      ).length;

    h.chunk(quiet()); // first chunk doubles as a keep-alive
    expect(sent()).toBe(1);
    for (let i = 0; i < 5; i++) {
      h.clock.t += 100;
      h.chunk(quiet());
    }
    expect(sent()).toBe(1); // idle silence is not streamed

    h.clock.t += 100;
    h.chunk(); // speech: the last 3 quiet chunks (pre-roll) go first, then the speech
    expect(sent()).toBe(5);

    h.clock.t += 1500;
    h.chunk(quiet()); // inside the hangover: the pause reaches the server's VAD
    expect(sent()).toBe(6);

    h.clock.t += 600;
    h.chunk(quiet()); // past the hangover, keep-alive not due yet
    expect(sent()).toBe(6);

    h.clock.t += 3000;
    h.chunk(quiet()); // keep-alive
    expect(sent()).toBe(7);
  });
});

describe("createGeminiRecognizer default deps", () => {
  it("constructs the global WebSocket with `new` (no arrow-function wrapper)", async () => {
    const made: string[] = [];
    class GlobalWS extends FakeWS {
      constructor(url: string) {
        super(url);
        made.push(url);
      }
    }
    const orig = globalThis.WebSocket;
    (globalThis as { WebSocket: unknown }).WebSocket = GlobalWS;
    const errors: RecognizerErrorCode[] = [];
    try {
      const source: MicSource = { onChunk: () => {}, close: () => {} };
      const rec = createGeminiRecognizer(
        {
          lang: "en-IN",
          onInterim: () => {},
          onFinal: () => {},
          onError: (c) => errors.push(c),
        },
        {
          fetch: (async () => tokenOk()) as unknown as GeminiDeps["fetch"],
          openMic: async () => source,
          isAudioPlaying: () => false,
        },
      );
      rec.start();
      await flush();
      expect(errors).toEqual([]);
      expect(made).toHaveLength(1);
      expect(made[0]).toContain("access_token=");
      rec.stop();
    } finally {
      (globalThis as { WebSocket: unknown }).WebSocket = orig;
    }
  });
});
