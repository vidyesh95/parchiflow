import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const KEY = "gem-secret-key-123";
let warn: ReturnType<typeof vi.spyOn>;

async function route() {
  vi.resetModules();
  return import("@/app/api/stt-token/route");
}

function req(ip = "9.9.9.9") {
  return new Request("http://localhost/api/stt-token", {
    method: "POST",
    headers: { "x-forwarded-for": ip },
  });
}

beforeEach(() => {
  vi.stubEnv("GEMINI_API_KEY", KEY);
  vi.stubEnv("GEMINI_STT", "");
  warn = vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("POST /api/stt-token", () => {
  it("no key -> unavailable, provider never called", async () => {
    vi.stubEnv("GEMINI_API_KEY", "");
    const f = vi.fn<typeof fetch>();
    vi.stubGlobal("fetch", f);
    const { POST } = await route();
    const res = await POST(req());
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: false, reason: "unavailable" });
    expect(f).not.toHaveBeenCalled();
  });

  it("GEMINI_STT=off -> unavailable", async () => {
    vi.stubEnv("GEMINI_STT", "off");
    const f = vi.fn<typeof fetch>();
    vi.stubGlobal("fetch", f);
    const { POST } = await route();
    expect(await (await POST(req())).json()).toEqual({ ok: false, reason: "unavailable" });
    expect(f).not.toHaveBeenCalled();
  });

  it("provider 429 -> unavailable with no provider text", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(
        async () => new Response("RESOURCE_EXHAUSTED quota PROVIDER-TEXT", { status: 429 }),
      ),
    );
    const { POST } = await route();
    const res = await POST(req());
    const text = await res.text();
    expect(JSON.parse(text)).toEqual({ ok: false, reason: "unavailable" });
    expect(text).not.toContain("PROVIDER-TEXT");
    expect(text).not.toContain(KEY);
    for (const call of warn.mock.calls) {
      expect(JSON.stringify(call)).not.toContain(KEY);
      expect(JSON.stringify(call)).not.toContain("PROVIDER-TEXT");
    }
  });

  it("fetch throw or missing name -> unavailable", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(async () => {
        throw new Error("boom " + KEY);
      }),
    );
    let { POST } = await route();
    expect(await (await POST(req("1.1.1.1"))).json()).toEqual({
      ok: false,
      reason: "unavailable",
    });
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(async () => Response.json({})),
    );
    ({ POST } = await route());
    expect(await (await POST(req("1.1.1.2"))).json()).toEqual({
      ok: false,
      reason: "unavailable",
    });
  });

  it("success -> token, setup and expiry; key never in the response", async () => {
    const f = vi.fn<typeof fetch>(async () => Response.json({ name: "auth_tokens/abc" }));
    vi.stubGlobal("fetch", f);
    const { POST } = await route();
    const before = Date.now();
    const res = await POST(req());
    expect(res.headers.get("cache-control")).toBe("no-store");
    const text = await res.text();
    expect(text).not.toContain(KEY);
    const body = JSON.parse(text);
    expect(body.ok).toBe(true);
    expect(body.token).toBe("auth_tokens/abc");
    expect(body.model).toBe("gemini-transcribe-live-1");
    expect(body.expiresAt).toBeGreaterThanOrEqual(before + 59_000);
    expect(body.setup.model).toBe("models/gemini-transcribe-live-1");
    expect(body.setup.inputAudioTranscription.languageCodes).toEqual([]);
    expect(body.setup.inputAudioTranscription.mode).toBe("VERBATIM");
    const vocab: string[] = body.setup.inputAudioTranscription.customVocabulary;
    expect(vocab.length).toBeGreaterThan(50);
    expect(vocab.length).toBeLessThanOrEqual(120);
    expect(new Set(vocab.map((v) => v.toLowerCase())).size).toBe(vocab.length);
    expect(vocab).toEqual(expect.arrayContaining(["Dolo 650", "Pan-D", "Azithral", "TDS", "SOS"]));

    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://generativelanguage.googleapis.com/v1beta/auth_tokens");
    expect((init.headers as Record<string, string>)["x-goog-api-key"]).toBe(KEY);
    const sent = JSON.parse(init.body as string);
    expect(sent.uses).toBe(1);
    expect(sent.bidiGenerateContentSetup).toEqual(body.setup);
    expect(Date.parse(sent.newSessionExpireTime)).toBe(body.expiresAt);
  });

  it("rate limited -> rate_limited without calling the provider", async () => {
    const f = vi.fn<typeof fetch>(async () => Response.json({ name: "t" }));
    vi.stubGlobal("fetch", f);
    const { POST } = await route();
    let last: unknown;
    for (let i = 0; i < 25; i++) last = await (await POST(req("7.7.7.7"))).json();
    expect(last).toEqual({ ok: false, reason: "rate_limited" });
    expect(f).toHaveBeenCalledTimes(20);
  });
});
