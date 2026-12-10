import { describe, expect, it } from "vitest";
import { DEFAULT_TTS_VOICE, normalizeTtsText, ttsCacheKey } from "../tts-key";

function refFnv1a64(s: string): string {
  let h = BigInt("0xcbf29ce484222325");
  const prime = BigInt("0x100000001b3");
  for (const b of new TextEncoder().encode(s)) {
    h = BigInt.asUintN(64, (h ^ BigInt(b)) * prime);
  }
  return h.toString(16).padStart(16, "0");
}

describe("normalizeTtsText", () => {
  it("collapses whitespace and trims", () => {
    expect(normalizeTtsText("  hello \n\t  world  ")).toBe("hello world");
  });
  it("NFC-normalizes Devanagari", () => {
    expect(normalizeTtsText("\u0928\u093c")).toBe("\u0929"); // न + nukta -> ऩ
  });
});

describe("ttsCacheKey", () => {
  const base = { text: "रमेश जी, दवा लें।", lang: "hi-IN", voice: DEFAULT_TTS_VOICE };

  it("is 16 lowercase hex chars", () => {
    expect(ttsCacheKey(base)).toMatch(/^[0-9a-f]{16}$/);
  });
  it("matches a BigInt FNV-1a 64 reference", () => {
    const s = `${normalizeTtsText(base.text)}|hi-IN|Shivani|gnani-v3`;
    expect(ttsCacheKey(base)).toBe(refFnv1a64(s));
    expect(ttsCacheKey({ text: "x", lang: "en-IN", voice: "V" })).toBe(refFnv1a64("x|en-IN|V|gnani-v3"));
  });
  it("treats NFC and NFD Devanagari as the same text", () => {
    const nfc = "किना"; // arbitrary
    const a = "क़ा".normalize("NFC");
    const b = "क़ा".normalize("NFD");
    expect(nfc.length).toBeGreaterThan(0);
    expect(ttsCacheKey({ ...base, text: a })).toBe(ttsCacheKey({ ...base, text: b }));
    const c = "ऩ"; // U+0929 precomposed vs U+0928 U+093C
    const d = "ऩ";
    expect(ttsCacheKey({ ...base, text: c })).toBe(ttsCacheKey({ ...base, text: d }));
  });
  it("collapses whitespace differences", () => {
    expect(ttsCacheKey({ ...base, text: "a   b\n c" })).toBe(ttsCacheKey({ ...base, text: " a b c " }));
  });
  it("differs by lang and voice", () => {
    expect(ttsCacheKey(base)).not.toBe(ttsCacheKey({ ...base, lang: "mr-IN" }));
    expect(ttsCacheKey(base)).not.toBe(ttsCacheKey({ ...base, voice: "Other" }));
  });
});
