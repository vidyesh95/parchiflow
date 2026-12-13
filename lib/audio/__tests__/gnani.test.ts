import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const AUDIO = new Uint8Array(1024).fill(7);

function okResponse(): Response {
  return new Response(AUDIO, { status: 200, headers: { "content-type": "audio/mpeg" } });
}

async function load() {
  vi.resetModules();
  return import("../gnani");
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubEnv("GNANI_API_KEY", "test-key-not-real");
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("gnaniSynthesize", () => {
  it("sends the documented request and returns mp3 bytes", async () => {
    const fetchMock = vi.fn<() => Promise<Response>>(async () => okResponse());
    vi.stubGlobal("fetch", fetchMock);
    const { gnaniSynthesize } = await load();
    const out = await gnaniSynthesize({ text: "namaste", lang: "hi-IN" });
    expect(out.byteLength).toBe(1024);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.vachana.ai/api/v1/tts/inference");
    expect((init.headers as Record<string, string>)["X-API-Key-ID"]).toBe("test-key-not-real");
    expect(JSON.parse(init.body as string)).toEqual({
      text: "namaste",
      voice: "Shivani",
      model: "timbre-v3.0",
      language: "hi-IN",
      audio_config: { container: "mp3", sample_rate: 24000, bitrate: "64k" },
    });
  });

  it("serializes concurrent calls with >=1000 ms between request starts", async () => {
    const starts: number[] = [];
    let active = 0;
    let maxActive = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        starts.push(Date.now());
        active++;
        maxActive = Math.max(maxActive, active);
        await new Promise((r) => setTimeout(r, 300));
        active--;
        return okResponse();
      }),
    );
    const { gnaniSynthesize } = await load();
    const a = gnaniSynthesize({ text: "one", lang: "en-IN" });
    const b = gnaniSynthesize({ text: "two", lang: "en-IN" });
    await vi.advanceTimersByTimeAsync(5000);
    await Promise.all([a, b]);
    expect(starts).toHaveLength(2);
    expect(starts[1] - starts[0]).toBeGreaterThanOrEqual(1000);
    expect(maxActive).toBe(1);
  });

  it("rejects with queue_timeout when the wait exceeds the budget", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        await new Promise((r) => setTimeout(r, 6000));
        return okResponse();
      }),
    );
    const { gnaniSynthesize } = await load();
    const a = gnaniSynthesize({ text: "slow", lang: "en-IN" });
    const b = gnaniSynthesize({ text: "waits", lang: "en-IN" });
    const bResult = b.then(
      () => "ok",
      (e: { kind: string }) => e.kind,
    );
    await vi.advanceTimersByTimeAsync(3000);
    expect(await bResult).toBe("queue_timeout");
    await vi.advanceTimersByTimeAsync(4000);
    await a;
  });

  it("maps 429 to rate_limited without leaking provider text or the key", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        Response.json(
          { detail: { error_code: "RATE_LIMITED", msg: "secret detail" } },
          { status: 429 },
        ),
      ),
    );
    const { gnaniSynthesize } = await load();
    const err = await gnaniSynthesize({ text: "hi", lang: "en-IN" }).catch(
      (e: Error & { kind: string }) => e,
    );
    expect((err as { kind: string }).kind).toBe("rate_limited");
    expect((err as Error).message).not.toContain("secret");
    expect((err as Error).message).not.toContain("test-key-not-real");
  });

  it("throws no_key when unset and invalid for over-long text", async () => {
    const { gnaniSynthesize } = await load();
    await expect(gnaniSynthesize({ text: "x".repeat(2049), lang: "en-IN" })).rejects.toMatchObject({
      kind: "invalid",
    });
    vi.stubEnv("GNANI_API_KEY", "");
    await expect(gnaniSynthesize({ text: "hi", lang: "en-IN" })).rejects.toMatchObject({
      kind: "no_key",
    });
  });
});
