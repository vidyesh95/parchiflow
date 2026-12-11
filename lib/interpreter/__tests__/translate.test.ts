import { describe, expect, it } from "vitest";
import { buildTranslatePrompt, cleanTranslation } from "../translate";

describe("cleanTranslation", () => {
  it("strips quotes, markdown and Translation: prefixes", () => {
    expect(cleanTranslation('"आपको बुखार है?"')).toBe("आपको बुखार है?");
    expect(cleanTranslation("“Do you have fever?”")).toBe("Do you have fever?");
    expect(cleanTranslation("**Translation:** तुम्हाला ताप आहे का?")).toBe("तुम्हाला ताप आहे का?");
    expect(cleanTranslation("Translation (Hindi): बुखार है")).toBe("बुखार है");
    expect(cleanTranslation("```\nfever for 3 days\n```")).toBe("fever for 3 days");
  });

  it("drops trailing notes after a blank line and joins wrapped lines", () => {
    expect(cleanTranslation("बुखार है?\n\nNote: this is informal")).toBe("बुखार है?");
    expect(cleanTranslation("line one\nline two")).toBe("line one line two");
  });

  it("returns null for empty output and caps very long output", () => {
    expect(cleanTranslation("  \n ")).toBeNull();
    expect(cleanTranslation('""')).toBeNull();
    expect(cleanTranslation("a".repeat(5000))?.length).toBe(800);
  });

  it("keeps numbers and drug names untouched", () => {
    expect(cleanTranslation("Azithromycin 500 mg 3 दिन")).toBe("Azithromycin 500 mg 3 दिन");
  });
});

describe("buildTranslatePrompt", () => {
  it("names the languages and script for a patient language", () => {
    const p = buildTranslatePrompt("Any chest pain?", "en-IN", "mr-IN");
    expect(p.system).toContain("from English to Marathi");
    expect(p.system).toContain("Devanagari");
    expect(p.system).toContain("drug names, numbers");
    expect(p.user).toBe("Any chest pain?");
  });

  it("uses plain English for the English target and caps input", () => {
    const p = buildTranslatePrompt("x".repeat(900), "kn-IN", "en-IN");
    expect(p.system).toContain("from Kannada to English");
    expect(p.system).toContain("plain, simple English");
    expect(p.user.length).toBe(400);
  });
});
