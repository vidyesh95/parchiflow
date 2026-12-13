import { describe, expect, it } from "vitest";
import { buildTransliteratePrompt, needsNativeScript } from "@/lib/interpreter/translate";

describe("needsNativeScript", () => {
  it("is true for romanised Marathi and Hindi", () => {
    expect(needsNativeScript("Doctor, mala 4 divsanpasun khup taap ahe", "mr-IN")).toBe(true);
    expect(needsNativeScript("mujhe bukhar hai", "hi-IN")).toBe(true);
  });
  it("is false for Devanagari text", () => {
    expect(needsNativeScript("मला ताप आहे", "mr-IN")).toBe(false);
  });
  it("is false for English in en-IN", () => {
    expect(needsNativeScript("I have fever", "en-IN")).toBe(false);
  });
  it("is false when any Indic script is present", () => {
    expect(needsNativeScript("डॉक्टर mala taap ahe", "mr-IN")).toBe(false);
  });
  it("is false for digits or a single Latin letter", () => {
    expect(needsNativeScript("650", "mr-IN")).toBe(false);
    expect(needsNativeScript("a", "mr-IN")).toBe(false);
  });
});

describe("buildTransliteratePrompt", () => {
  it("names the language and script and trims the text", () => {
    const p = buildTransliteratePrompt("  mala taap ahe  ", "mr-IN");
    expect(p.system).toContain("Marathi");
    expect(p.system).toContain("Devanagari");
    expect(p.user).toBe("mala taap ahe");
  });
});
