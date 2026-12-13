import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/env", () => ({
  getGeminiConfig: vi.fn<() => unknown>(),
  getGeminiTtsConfig: () => ({ model: "tts-test", voice: "Kore" }),
}));

import { getGeminiConfig } from "@/lib/env";
import { POST } from "@/app/api/tts/route";
import { resetRateLimit } from "@/lib/llm/rate-limit";

const mockedCfg = vi.mocked(getGeminiConfig);
const fetchMock = vi.fn<typeof fetch>();

function req(body: unknown): Request {
  return new Request("http://localhost/api/tts", {
    method: "POST",
    headers: { "content-type": "application/json", "x-forwarded-for": "1.2.3.4" },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

const valid = { text: "Parchi ready. Printing now.", lang: "en-IN" };

beforeEach(() => {
  resetRateLimit();
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("POST /api/tts", () => {
  it("returns local/no_key without calling Gemini when no key is configured", async () => {
    mockedCfg.mockReturnValue({ available: false });
    const res = await POST(req(valid));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ source: "local", reason: "no_key" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("returns local/invalid for a bad body", async () => {
    mockedCfg.mockReturnValue({ available: true, apiKey: "k", model: "m" });
    expect(await (await POST(req({ text: "", lang: "en-IN" }))).json()).toEqual({
      source: "local",
      reason: "invalid",
    });
    expect(await (await POST(req("not json"))).json()).toEqual({
      source: "local",
      reason: "invalid",
    });
  });

  it("returns PCM and parsed sample rate on success", async () => {
    mockedCfg.mockReturnValue({ available: true, apiKey: "k", model: "m" });
    fetchMock.mockResolvedValue(
      new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  { inlineData: { mimeType: "audio/L16;codec=pcm;rate=24000", data: "AAAA" } },
                ],
              },
            },
          ],
        }),
        { status: 200 },
      ),
    );
    const body = (await (await POST(req(valid))).json()) as Record<string, unknown>;
    expect(body.source).toBe("gemini");
    expect(body.pcmBase64).toBe("AAAA");
    expect(body.sampleRate).toBe(24000);
  });

  it("returns local/error when Gemini fails", async () => {
    mockedCfg.mockReturnValue({ available: true, apiKey: "k", model: "m" });
    fetchMock.mockResolvedValue(new Response("nope", { status: 500 }));
    const res = await POST(req(valid));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ source: "local", reason: "error" });
  });
});
