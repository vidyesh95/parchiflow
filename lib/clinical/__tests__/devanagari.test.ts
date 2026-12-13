import { describe, expect, it } from "vitest";
import { analyzeConversation, parseDictation } from "@/lib/clinical";

describe("Devanagari / unpunctuated input", () => {
  it("parses Devanagari dictation", () => {
    const p = parseDictation("टैब डोलो 650 दिन में 3 बार 5 दिन खाने के बाद", "hi-IN");
    expect(p.rows[0]).toMatchObject({
      drugId: "dolo-650",
      frequency: "TDS",
      durationDays: 5,
      meal: "after_food",
    });
  });

  it("parses Hinglish word-number dictation without punctuation", () => {
    const p = parseDictation(
      "tab dolo 650 teen baar paanch din khali pet tab cetzine 10 raat ko",
      "hi-IN",
    );
    expect(p.rows.map((r) => [r.drugId, r.frequency, r.durationDays, r.meal])).toEqual([
      ["dolo-650", "TDS", 5, "empty_stomach"],
      ["cetzine-10", "HS", null, "any"],
    ]);
  });

  it("detects Devanagari symptoms with negation", () => {
    const a = analyzeConversation("उलटी नहीं है, पेट में जलन है", "hi-IN", "patient");
    expect(a.symptoms.map((s) => [s.key, s.negated])).toEqual([
      ["vomiting", true],
      ["gastritis", false],
    ]);
  });

  it("no symptoms for plain command text", () => {
    expect(analyzeConversation("Write parchi", "en-IN").symptoms).toEqual([]);
  });
});
