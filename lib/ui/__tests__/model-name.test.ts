import { describe, expect, it } from "vitest";
import { friendlyModelName } from "../model-name";

describe("friendlyModelName", () => {
  it("formats flash-lite", () =>
    expect(friendlyModelName("gemini-3.5-flash-lite")).toBe("Gemini 3.5 Flash-Lite"));
  it("formats flash and pro", () => {
    expect(friendlyModelName("gemini-2.5-flash")).toBe("Gemini 2.5 Flash");
    expect(friendlyModelName("gemini-3-pro")).toBe("Gemini 3 Pro");
  });
  it("strips a models/ prefix", () =>
    expect(friendlyModelName("models/gemini-2.5-flash")).toBe("Gemini 2.5 Flash"));
  it("falls back to Gemini", () => {
    expect(friendlyModelName(null)).toBe("Gemini");
    expect(friendlyModelName("")).toBe("Gemini");
    expect(friendlyModelName("gemini")).toBe("Gemini");
    expect(friendlyModelName("something-else")).toBe("Gemini");
  });
});
