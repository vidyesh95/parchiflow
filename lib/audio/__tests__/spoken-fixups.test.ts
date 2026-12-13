import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parseDictation } from "@/lib/clinical/rx-parser";
import { fixSpokenText } from "../spoken-fixups";

describe("English-in-Devanagari -> Latin", () => {
  it("rewrites a diagnosis line", () => {
    const r = fixSpokenText("डायग्नोसिस व्हायरल फीवर, सस्पेक्टेड डेंग्यू.");
    expect(r.text).toBe("Diagnosis viral fever, suspected dengue.");
    expect(r.lang).toBe("en-IN");
    expect(r.changed).toBe(true);
    const p = parseDictation(r.text, "en-IN");
    expect(p.diagnosis).not.toBeNull();
    expect(p.diagnosis?.toLowerCase()).toContain("viral fever");
  });

  it("rewrites a drug row", () => {
    const r = fixSpokenText("टॅब डोलो 650 टीडीएस फॉर 3 डेज आफ्टर फूड.");
    expect(r.text.startsWith("Tab Dolo 650 TDS for 3 days after food")).toBe(true);
    expect(r.lang).toBe("en-IN");
    const p = parseDictation(r.text, "en-IN");
    expect(p.rows.some((row) => row.drugId === "dolo-650")).toBe(true);
  });

  it("rewrites an advise line", () => {
    const r = fixSpokenText("ॲडव्हाइस सीबीसी अँड डेंग्यू एनएस1 टेस्ट.");
    expect(r.text).toContain("CBC");
    expect(r.text).toContain("NS1");
    expect(r.text.toLowerCase()).toContain("advise");
    expect(r.lang).toBe("en-IN");
  });

  it("converts danda to a full stop", () => {
    const r = fixSpokenText("डायग्नोसिस डेंग्यू।");
    expect(r.text).toBe("Diagnosis dengue.");
  });
});

describe("Tap -> Tab before a drug", () => {
  it("fixes Tap Dolo", () => {
    const r = fixSpokenText("Tap Dolo 650");
    expect(r.text).toBe("Tab Dolo 650");
    expect(r.changed).toBe(true);
    expect(r.lang).toBeUndefined();
  });
  it("fixes lowercase", () => {
    expect(fixSpokenText("tap dolo 650 tds").text).toBe("Tab dolo 650 tds");
  });
  it("leaves tap water / tap here alone", () => {
    for (const s of ["Open the tap water", "tap here", "Tap"]) {
      const r = fixSpokenText(s);
      expect(r.text).toBe(s);
      expect(r.changed).toBe(false);
    }
  });
});

describe("unchanged lines", () => {
  const NEGATIVES = [
    "डॉक्टर, मला चार दिवसांपासून खूप ताप आहे आणि सगळं अंग दुखतं.",
    "डोकं दुखतं का? डोळ्यामागे दुखतं का?",
    "हो, डोकं दुखतं आणि डोळ्यामागे पण दुखतं.",
    "हिरड्यांतून रक्त येतं का? अंगावर पुरळ आहे का?",
    "नाही, असं काही नाही.",
    "मला दोन दिवसांपासून घसा दुखतो आणि खोकला आहे",
    "पाणी जास्त प्या, आराम करा. तीन दिवसांनी परत या.",
    "मुझे पेट का दर्द है",
    "तेल वाला खाना मत खाओ, पानी ज़्यादा पियो।",
    "राइट पर्ची", // a single English token of two: stays Devanagari
    "मी डोलो घेतली होती",
    "Do you have a headache? Any pain behind the eyes?",
  ];
  for (const line of NEGATIVES) {
    it(`keeps: ${line}`, () => {
      const r = fixSpokenText(line);
      expect(r.text).toBe(line);
      expect(r.changed).toBe(false);
      expect(r.lang).toBeUndefined();
    });
  }

  it("keeps every Devanagari line in the live-marathi tests", () => {
    const files = [
      "lib/workflow/__tests__/live-marathi.test.ts",
      "lib/workflow/__tests__/live-interpreter-marathi.test.ts",
    ];
    let count = 0;
    for (const f of files) {
      const src = readFileSync(join(process.cwd(), f), "utf8");
      for (const m of src.matchAll(/"([^"\n]*)"/g)) {
        const line = m[1] ?? "";
        if (!/[ऀ-ॿ]/.test(line)) continue;
        // Excluded: it() titles that are English sentences with one Devanagari word ("keeps मराठी");
        // they are not spoken lines, and converting the lone word to Latin is harmless anyway.
        if (/[A-Za-z]/.test(line)) continue;
        count++;
        const r = fixSpokenText(line);
        expect(r.changed, line).toBe(false);
        expect(r.text, line).toBe(line);
      }
    }
    expect(count).toBeGreaterThan(10);
  });
});
