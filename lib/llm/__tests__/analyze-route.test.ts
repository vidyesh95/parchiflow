import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/env", () => ({ getGeminiConfig: vi.fn<() => unknown>() }));

import { getGeminiConfig } from "@/lib/env";
import { POST } from "@/app/api/analyze/route";
import { checkRateLimit, resetRateLimit } from "@/lib/llm/rate-limit";

const mockedCfg = vi.mocked(getGeminiConfig);
const fetchMock = vi.fn<typeof fetch>();

const analysis = {
  speaker: "patient",
  gloss: "Fever for 3 days.",
  symptoms: [{ key: "fever", term: "fever", source: "bukhar", durationDays: 3, negated: false }],
  askedKeys: [],
  diagnosis: null,
  rxRows: [],
  labs: [],
  advice: [],
};

function geminiOk(text: string): Response {
  return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] }), {
    status: 200,
    headers: { "content-type": "application/json" },
  });
}

function req(body: unknown, ip = "1.2.3.4"): Request {
  return new Request("http://localhost/api/analyze", {
    method: "POST",
    headers: { "content-type": "application/json", "x-forwarded-for": `${ip}, 10.0.0.1` },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

const validBody = { mode: "conversation", text: "teen din se bukhar hai", lang: "hi-IN" };

beforeEach(() => {
  resetRateLimit();
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  mockedCfg.mockReturnValue({ available: true, apiKey: "test-key", model: "gemini-test" });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("POST /api/analyze", () => {
  it("returns invalid for bad JSON and bad schema", async () => {
    const a = await POST(req("{nope"));
    expect(await a.json()).toEqual({ source: "local", reason: "invalid" });
    const b = await POST(req({ mode: "x" }));
    expect(b.status).toBe(200);
    expect(await b.json()).toEqual({ source: "local", reason: "invalid" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("returns no_key without calling Gemini", async () => {
    mockedCfg.mockReturnValue({ available: false });
    const res = await POST(req(validBody));
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({ source: "local", reason: "no_key" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("returns rate_limited (200) after 20 requests/min per IP", async () => {
    fetchMock.mockImplementation(async () => geminiOk(JSON.stringify(analysis)));
    for (let i = 0; i < 20; i++) {
      const ok = await (await POST(req(validBody))).json();
      expect(ok.source).toBe("gemini");
    }
    const res = await POST(req(validBody));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ source: "local", reason: "rate_limited" });
    // A different IP is unaffected.
    const other = await (await POST(req(validBody, "9.9.9.9"))).json();
    expect(other.source).toBe("gemini");
  });

  it("returns timeout when fetch rejects with TimeoutError / AbortError", async () => {
    fetchMock.mockRejectedValueOnce(new DOMException("timed out", "TimeoutError"));
    expect(await (await POST(req(validBody))).json()).toEqual({
      source: "local",
      reason: "timeout",
    });
    fetchMock.mockRejectedValueOnce(new DOMException("aborted", "AbortError"));
    expect(await (await POST(req(validBody))).json()).toEqual({
      source: "local",
      reason: "timeout",
    });
  });

  it("accepts an older response without advice (defaults to [])", async () => {
    const { advice: _a, ...legacy } = analysis;
    fetchMock.mockResolvedValueOnce(geminiOk(JSON.stringify(legacy)));
    const json = await (await POST(req(validBody))).json();
    expect(json.source).toBe("gemini");
    expect(json.analysis.advice).toEqual([]);
  });

  it("returns gemini analysis on success and sends key in header only", async () => {
    fetchMock.mockResolvedValueOnce(geminiOk(JSON.stringify(analysis)));
    const res = await POST(req(validBody));
    const json = await res.json();
    expect(json.source).toBe("gemini");
    expect(json.analysis).toEqual(analysis);
    expect(typeof json.latencyMs).toBe("number");

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-test:generateContent",
    );
    expect(url).not.toContain("test-key");
    expect((init.headers as Record<string, string>)["x-goog-api-key"]).toBe("test-key");
    const sent = JSON.parse(init.body as string);
    expect(sent.generationConfig.responseMimeType).toBe("application/json");
    expect(sent.generationConfig.temperature).toBe(0.1);
  });

  it("returns invalid for malformed JSON or schema-violating output", async () => {
    fetchMock.mockResolvedValueOnce(geminiOk("{not json"));
    expect(await (await POST(req(validBody))).json()).toEqual({
      source: "local",
      reason: "invalid",
    });
    fetchMock.mockResolvedValueOnce(geminiOk(JSON.stringify({ speaker: "nurse" })));
    expect(await (await POST(req(validBody))).json()).toEqual({
      source: "local",
      reason: "invalid",
    });
  });

  it("returns error on upstream HTTP failure", async () => {
    fetchMock.mockResolvedValueOnce(new Response("boom", { status: 500 }));
    expect(await (await POST(req(validBody))).json()).toEqual({
      source: "local",
      reason: "error",
    });
  });
});

describe("checkRateLimit", () => {
  beforeEach(() => resetRateLimit());

  it("slides the per-IP window", () => {
    const t0 = 1_000_000;
    for (let i = 0; i < 20; i++) expect(checkRateLimit("a", t0)).toBe(true);
    expect(checkRateLimit("a", t0 + 1000)).toBe(false);
    expect(checkRateLimit("a", t0 + 60_001)).toBe(true);
  });

  it("enforces the global hourly cap", () => {
    const t0 = 5_000_000;
    let allowed = 0;
    for (let i = 0; i < 320; i++) {
      if (checkRateLimit(`ip${i}`, t0 + i * 100)) allowed++;
    }
    expect(allowed).toBe(300);
  });
});
