import { describe, expect, it } from "vitest";
import { chunkSpoken, composeExplain, MAX_SPOKEN_CHARS } from "@/lib/explain/compose";
import { decodeExplain } from "@/lib/explain/codec";
import type { ExplainPayload } from "@/lib/contracts";

const DENGUE = decodeExplain(
  "p=dengue&l=hi&m=dolo-650:tds:5:af,pan-40:od:5:bf,ors-electral:qid:3:an",
) as ExplainPayload;

describe("composeExplain", () => {
  it("is deterministic (byte-identical spokenText)", () => {
    expect(composeExplain(DENGUE).spokenText).toBe(
      composeExplain({ ...DENGUE, meds: [...DENGUE.meds] }).spokenText,
    );
  });

  it("Hindi output contains Devanagari and the dengue danger signs", () => {
    const c = composeExplain(DENGUE);
    expect(c.spokenText).toMatch(/[ऀ-ॿ]/);
    expect(c.title).toBe("डेंगू की आशंका");
    expect(c.meds).toHaveLength(3);
    expect(c.meds[0].name).toBe("Dolo 650 (Paracetamol 650mg)");
    expect(c.meds[0].purpose).toBe("बुखार और दर्द के लिए");
    expect(c.meds[0].schedule).toBe("सुबह-दोपहर-रात, खाने के बाद");
    expect(c.meds[0].days).toBe("5 दिन तक");
    expect(c.dangerSigns.length).toBeGreaterThanOrEqual(4);
    expect(c.dangerTitle).toContain("अस्पताल");
  });

  it("keeps every chunk within the TTS limit, for every language", () => {
    for (const lang of ["hi", "mr", "en", "ta"] as const) {
      const c = composeExplain({ ...DENGUE, lang });
      expect(c.spokenChunks.length).toBeGreaterThan(0);
      for (const ch of c.spokenChunks) expect(ch.length).toBeLessThanOrEqual(MAX_SPOKEN_CHARS);
      expect(c.spokenChunks.join(" ")).toBe(c.spokenText);
    }
  });

  it("falls back to generic danger signs when there is no protocol, and handles empty meds", () => {
    const c = composeExplain({ protocolId: null, lang: "en", meds: [] });
    expect(c.meds).toEqual([]);
    expect(c.dangerSigns.length).toBeGreaterThanOrEqual(4);
    expect(c.spokenText).not.toMatch(/undefined/);
  });

  it("chunkSpoken splits oversized sentences", () => {
    const out = chunkSpoken(["word ".repeat(400).trim()], 100);
    expect(out.every((c) => c.length <= 100)).toBe(true);
  });
});
