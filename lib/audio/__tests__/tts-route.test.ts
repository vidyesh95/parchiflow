import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const gnani = vi.hoisted(() => ({
  gnaniAvailable: vi.fn(() => true),
  gnaniSynthesize: vi.fn(),
}));
vi.mock("@/lib/audio/gnani", () => gnani);

const MP3 = new Uint8Array(512).fill(3).buffer;
let n = 0;
const url = (t: string, extra = "") => `http://localhost/api/tts?t=${encodeURIComponent(t)}&l=hi-IN${extra}`;
const uniq = (label: string) => `${label} ${++n} ${Math.random()}`;

function geminiOk(): Response {
  return Response.json({
    candidates: [{ content: { parts: [{ inlineData: { mimeType: "audio/L16;rate=24000", data: Buffer.alloc(200).toString("base64") } }] } }],
  });
}

async function route() {
  vi.resetModules();
  return import("@/app/api/tts/route");
}

beforeEach(() => {
  gnani.gnaniAvailable.mockReturnValue(true);
  gnani.gnaniSynthesize.mockReset();
  vi.stubEnv("GEMINI_API_KEY", "gem-test-key");
  vi.stubGlobal("fetch", vi.fn(async () => geminiOk()));
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("GET /api/tts", () => {
  it("gnani ok -> 200 audio/mpeg with public immutable cache", async () => {
    gnani.gnaniSynthesize.mockResolvedValue(MP3);
    const { GET } = await route();
    const res = await GET(new Request(url(uniq("ok"))));
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("audio/mpeg");
    expect(res.headers.get("x-tts-provider")).toBe("gnani");
    expect(res.headers.get("cache-control")).toContain("public");
    expect(res.headers.get("cache-control")).toContain("immutable");
    expect((await res.arrayBuffer()).byteLength).toBe(512);
  });

  it("serves repeats from the LRU and de-duplicates concurrent identical requests", async () => {
    gnani.gnaniSynthesize.mockImplementation(async () => {
      await new Promise((r) => setTimeout(r, 20));
      return MP3;
    });
    const { GET } = await route();
    const u = url(uniq("dup"));
    await Promise.all([GET(new Request(u)), GET(new Request(u)), GET(new Request(u))]);
    await GET(new Request(u));
    expect(gnani.gnaniSynthesize).toHaveBeenCalledTimes(1);
  });

  it("gnani 429 + gemini ok -> 200 wav with no-store", async () => {
    gnani.gnaniSynthesize.mockRejectedValue(Object.assign(new Error("gnani rate_limited (429)"), { kind: "rate_limited" }));
    const { GET } = await route();
    const res = await GET(new Request(url(uniq("fb")), { headers: { "x-forwarded-for": "10.0.0.1" } }));
    expect(res.status).toBe(200);
    expect(res.headers.get("x-tts-provider")).toBe("gemini");
    expect(res.headers.get("content-type")).toBe("audio/wav");
    expect(res.headers.get("cache-control")).toBe("no-store");
    const body = new Uint8Array(await res.arrayBuffer());
    expect(String.fromCharCode(...body.slice(0, 4))).toBe("RIFF");
  });

  it("both providers fail -> 204 with no-store and no body", async () => {
    gnani.gnaniSynthesize.mockRejectedValue(Object.assign(new Error("x"), { kind: "http" }));
    vi.stubGlobal("fetch", vi.fn(async () => new Response("quota exceeded", { status: 429 })));
    const { GET } = await route();
    const res = await GET(new Request(url(uniq("dead")), { headers: { "x-forwarded-for": "10.0.0.2" } }));
    expect(res.status).toBe(204);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.text()).toBe("");
  });

  it("zero-key (no gnani, no gemini) -> 204", async () => {
    gnani.gnaniAvailable.mockReturnValue(false);
    vi.stubEnv("GEMINI_API_KEY", "");
    const { GET } = await route();
    const res = await GET(new Request(url(uniq("nokey"))));
    expect(res.status).toBe(204);
    expect(gnani.gnaniSynthesize).not.toHaveBeenCalled();
  });

  it("bad lang -> 400", async () => {
    const { GET } = await route();
    const res = await GET(new Request("http://localhost/api/tts?t=hello&l=fr-FR"));
    expect(res.status).toBe(400);
  });

  it("missing text, over-long text and bad voice -> 400", async () => {
    const { GET } = await route();
    expect((await GET(new Request("http://localhost/api/tts?l=hi-IN"))).status).toBe(400);
    expect((await GET(new Request(url("x".repeat(601))))).status).toBe(400);
    expect((await GET(new Request(url("hello", "&v=bad%20voice%22")))).status).toBe(400);
  });
});

describe("POST /api/tts (existing JSON contract)", () => {
  it("returns gemini pcm JSON and never calls gnani", async () => {
    const { POST } = await route();
    const res = await POST(
      new Request("http://localhost/api/tts", {
        method: "POST",
        headers: { "x-forwarded-for": "10.0.0.3" },
        body: JSON.stringify({ text: "hello", lang: "en-IN" }),
      }),
    );
    const json = await res.json();
    expect(res.status).toBe(200);
    expect(json.source).toBe("gemini");
    expect(json.sampleRate).toBe(24000);
    expect(gnani.gnaniSynthesize).not.toHaveBeenCalled();
  });

  it("invalid body -> local/invalid", async () => {
    const { POST } = await route();
    const res = await POST(new Request("http://localhost/api/tts", { method: "POST", body: "{}" }));
    expect(await res.json()).toEqual({ source: "local", reason: "invalid" });
  });
});
