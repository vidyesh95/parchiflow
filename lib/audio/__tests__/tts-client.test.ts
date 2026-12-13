import { describe, expect, it } from "vitest";
import { ttsAudioUrlSync } from "../tts-client";
import { ttsCacheKey } from "../tts-key";

describe("ttsAudioUrlSync with roles", () => {
  it("adds r=<role> and drops v when a role is set", () => {
    const u = new URL(
      ttsAudioUrlSync({ text: "hello", lang: "en-IN", role: "doctor" }, null),
      "http://x",
    );
    expect(u.pathname).toBe("/api/tts");
    expect(u.searchParams.get("r")).toBe("doctor");
    expect(u.searchParams.get("v")).toBeNull();
    expect(u.searchParams.get("t")).toBe("hello");
  });
  it("keeps the legacy v param without a role", () => {
    const u = new URL(ttsAudioUrlSync({ text: "hello", lang: "en-IN" }, null), "http://x");
    expect(u.searchParams.get("v")).toBe("Shivani");
    expect(u.searchParams.get("r")).toBeNull();
  });
  it("looks up the manifest by the role key", () => {
    const key = ttsCacheKey({ text: "hello", lang: "en-IN", role: "assistant" });
    const m = { [key]: { lang: "en-IN", voice: "Charon", text: "hello" } };
    expect(ttsAudioUrlSync({ text: "hello", lang: "en-IN", role: "assistant" }, m)).toBe(
      `/audio/${key}.mp3`,
    );
    expect(ttsAudioUrlSync({ text: "hello", lang: "en-IN", role: "doctor" }, m)).toContain(
      "/api/tts",
    );
  });
});
