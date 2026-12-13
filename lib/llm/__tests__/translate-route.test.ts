import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/env", () => ({ getGeminiConfig: vi.fn<() => unknown>() }));

import { getGeminiConfig } from "@/lib/env";
import { POST } from "@/app/api/translate/route";
import { resetRateLimit } from "@/lib/llm/rate-limit";

const mockedCfg = vi.mocked(getGeminiConfig);
const fetchMock = vi.fn<typeof fetch>();

const gem = (text: string): Response =>
  new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] }), {
    status: 200,
    headers: { "content-type": "application/json" },
  });

const req = (body: unknown): Request =>
  new Request("http://localhost/api/translate", {
    method: "POST",
    headers: { "content-type": "application/json", "x-forwarded-for": "9.9.9.9" },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });

beforeEach(() => {
  resetRateLimit();
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  mockedCfg.mockReturnValue({ available: true, apiKey: "test-key", model: "gemini-test" });
});
afterEach(() => vi.unstubAllGlobals());

describe("POST /api/translate", () => {
  it("rejects bad input with 200 + invalid", async () => {
    for (const b of [
      "{nope",
      { text: "", from: "en-IN", to: "hi-IN" },
      { text: "hi", from: "xx", to: "hi-IN" },
      { text: "a".repeat(401), from: "en-IN", to: "hi-IN" },
    ]) {
      const res = await POST(req(b));
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ text: null, reason: "invalid" });
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("returns no_key without calling Gemini", async () => {
    mockedCfg.mockReturnValue({ available: false });
    const res = await POST(req({ text: "Any fever?", from: "en-IN", to: "hi-IN" }));
    expect(await res.json()).toEqual({ text: null, reason: "no_key" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("translates, cleans the output and caches", async () => {
    fetchMock.mockResolvedValue(gem('"क्या आपको बुखार है?"'));
    const body = { text: "Do you have fever cache test?", from: "en-IN", to: "hi-IN" };
    const a = await POST(req(body));
    expect(await a.json()).toEqual({ text: "क्या आपको बुखार है?" });
    const b = await POST(req(body));
    expect(await b.json()).toEqual({ text: "क्या आपको बुखार है?" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const sent = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body)) as {
      generationConfig: { temperature: number };
    };
    expect(sent.generationConfig.temperature).toBe(0.2);
  });

  it("maps upstream failure to error and timeout to timeout (always 200)", async () => {
    fetchMock.mockResolvedValueOnce(new Response("nope", { status: 429 }));
    const a = await POST(req({ text: "failure one", from: "en-IN", to: "ta-IN" }));
    expect(a.status).toBe(200);
    expect(await a.json()).toEqual({ text: null, reason: "error" });
    fetchMock.mockRejectedValueOnce(Object.assign(new Error("t"), { name: "TimeoutError" }));
    const b = await POST(req({ text: "failure two", from: "en-IN", to: "ta-IN" }));
    expect(await b.json()).toEqual({ text: null, reason: "timeout" });
  });
});
