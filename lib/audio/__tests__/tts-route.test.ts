import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { GnaniRequest } from "@/lib/audio/gnani";

const gnani = vi.hoisted(() => ({
  gnaniAvailable: vi.fn<() => boolean>(() => true),
  gnaniSynthesize: vi.fn<(req: GnaniRequest) => Promise<ArrayBuffer>>(),
}));
vi.mock("@/lib/audio/gnani", () => gnani);

const MP3 = new Uint8Array(512).fill(3).buffer;
let n = 0;
const url = (t: string, extra = "") =>
  `http://localhost/api/tts?t=${encodeURIComponent(t)}&l=hi-IN${extra}`;
const uniq = (label: string) => `${label} ${++n} ${Math.random()}`;

function geminiOk(): Response {
  return Response.json({
    candidates: [
      {
        content: {
          parts: [
            {
              inlineData: {
                mimeType: "audio/L16;rate=24000",
                data: Buffer.alloc(200).toString("base64"),
              },
            },
          ],
        },
      },
    ],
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
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => geminiOk()),
  );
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
    gnani.gnaniSynthesize.mockRejectedValue(
      Object.assign(new Error("gnani rate_limited (429)"), { kind: "rate_limited" }),
    );
    const { GET } = await route();
    const res = await GET(
      new Request(url(uniq("fb")), { headers: { "x-forwarded-for": "10.0.0.1" } }),
    );
    expect(res.status).toBe(200);
    expect(res.headers.get("x-tts-provider")).toBe("gemini");
    expect(res.headers.get("content-type")).toBe("audio/wav");
    expect(res.headers.get("cache-control")).toBe("no-store");
    const body = new Uint8Array(await res.arrayBuffer());
    expect(String.fromCharCode(...body.slice(0, 4))).toBe("RIFF");
  });

  it("both providers fail -> 204 with no-store and no body", async () => {
    gnani.gnaniSynthesize.mockRejectedValue(Object.assign(new Error("x"), { kind: "http" }));
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("quota exceeded", { status: 429 })),
    );
    const { GET } = await route();
    const res = await GET(
      new Request(url(uniq("dead")), { headers: { "x-forwarded-for": "10.0.0.2" } }),
    );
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

const rurl = (t: string, role: string) =>
  `http://localhost/api/tts?t=${encodeURIComponent(t)}&l=en-IN&r=${role}`;
const geminiBody = () => {
  const call = (fetch as unknown as ReturnType<typeof vi.fn>).mock.calls.at(-1)!;
  return { url: String(call[0]), body: JSON.parse(String(call[1].body)) };
};

describe("GET /api/tts role resolution", () => {
  it("gemini role: voice + style prefix in the request, text unchanged after it, publicly cacheable", async () => {
    const { GET } = await route();
    const text = uniq("Doctor, confirm Dolo 650?");
    const res = await GET(
      new Request(rurl(text, "assistant"), { headers: { "x-forwarded-for": "10.1.0.1" } }),
    );
    expect(res.status).toBe(200);
    expect(res.headers.get("x-tts-provider")).toBe("gemini");
    expect(res.headers.get("cache-control")).toContain("immutable");
    expect(gnani.gnaniSynthesize).not.toHaveBeenCalled();
    const { body } = geminiBody();
    expect(body.generationConfig.speechConfig.voiceConfig.prebuiltVoiceConfig.voiceName).toBe(
      "Charon",
    );
    const sent: string = body.contents[0].parts[0].text;
    expect(sent.endsWith(` ${text}`)).toBe(true);
    expect(sent.startsWith("Speak in a calm, precise, warm British English accent")).toBe(true);
  });

  it("a model that would read the style aloud gets the plain line in the cast voice", async () => {
    vi.stubEnv("GEMINI_TTS_MODEL", "gemini-3.8-flash-lite-tts");
    const { GET } = await route();
    const text = uniq("Dropped. Paracetamol stays for fever.");
    const res = await GET(
      new Request(rurl(text, "assistant"), { headers: { "x-forwarded-for": "10.1.0.9" } }),
    );
    expect(res.status).toBe(200);
    const { url: calledUrl, body } = geminiBody();
    expect(calledUrl).toContain("gemini-3.8-flash-lite-tts");
    expect(body.contents[0].parts[0].text).toBe(text);
    expect(body.generationConfig.speechConfig.voiceConfig.prebuiltVoiceConfig.voiceName).toBe(
      "Charon",
    );
  });

  it("gnani role: uses the cast voice (and speed) and is publicly cacheable", async () => {
    gnani.gnaniSynthesize.mockResolvedValue(MP3);
    const { GET } = await route();
    const res = await GET(new Request(rurl(uniq("namaste"), "elder_m")));
    expect(res.headers.get("x-tts-provider")).toBe("gnani");
    expect(res.headers.get("cache-control")).toContain("immutable");
    expect(gnani.gnaniSynthesize).toHaveBeenCalledWith(
      expect.objectContaining({ voice: "Mahendra", speed: 0.8 }),
    );
    gnani.gnaniSynthesize.mockClear();
    await GET(new Request(rurl(uniq("hello"), "patient_f")));
    expect(gnani.gnaniSynthesize).toHaveBeenCalledWith(
      expect.objectContaining({ voice: "Neelam" }),
    );
  });

  it("gnani role never crosses to Gemini: 204 so the browser plays the role's voice", async () => {
    const fetchSpy = vi.fn<() => Promise<Response>>(async () => new Response("x", { status: 200 }));
    vi.stubGlobal("fetch", fetchSpy);
    gnani.gnaniSynthesize.mockRejectedValue(Object.assign(new Error("x"), { kind: "http" }));
    const { GET } = await route();
    const res = await GET(
      new Request(rurl(uniq("fallback"), "doctor"), { headers: { "x-forwarded-for": "10.1.0.2" } }),
    );
    expect(res.status).toBe(204);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("gemini role never crosses to Gnani: 204 so the browser plays the role's voice", async () => {
    const order: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        order.push("gemini");
        return new Response("boom", { status: 429 });
      }),
    );
    gnani.gnaniSynthesize.mockImplementation(async () => {
      order.push("gnani");
      return MP3;
    });
    const { GET } = await route();
    const res = await GET(
      new Request(rurl(uniq("child line"), "child"), {
        headers: { "x-forwarded-for": "10.1.0.3" },
      }),
    );
    expect(order).toEqual(["gemini"]);
    expect(res.status).toBe(204);
  });

  it("both providers fail for a role -> 204", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("x", { status: 500 })),
    );
    gnani.gnaniSynthesize.mockRejectedValue(Object.assign(new Error("x"), { kind: "http" }));
    const { GET } = await route();
    const res = await GET(
      new Request(rurl(uniq("dead"), "assistant"), { headers: { "x-forwarded-for": "10.1.0.4" } }),
    );
    expect(res.status).toBe(204);
  });

  it("rejects an unknown role", async () => {
    const { GET } = await route();
    expect((await GET(new Request(rurl("hi", "villain")))).status).toBe(400);
  });

  it("different roles for the same text are separate cache entries", async () => {
    gnani.gnaniSynthesize.mockResolvedValue(MP3);
    const { GET } = await route();
    const t = uniq("same text");
    await GET(new Request(rurl(t, "patient_m")));
    await GET(new Request(rurl(t, "patient_f")));
    expect(gnani.gnaniSynthesize).toHaveBeenCalledTimes(2);
  });
});
