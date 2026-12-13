import { describe, expect, it } from "vitest";
import { createInitialState } from "@/lib/workflow/initial";
import { commitPrompt } from "@/lib/workflow/reducer";
import { buildWhatsAppLayout, buildWhatsAppMessage } from "../whatsapp";
import { detectLang } from "../lang-detect";
import { detectSpeaker } from "../lexicon";
import { detectCommand, resolveByVoice, resolveFindingAnswer } from "../commands";
import { normalize } from "../normalize";
import { LangCodeSchema } from "../schemas";
import { EXPLAIN_LANG } from "@/lib/contracts";
import { explainLangFor } from "@/lib/explain/codec";
import type { LangCode } from "../types";
import type { WorkflowState } from "@/lib/workflow/types";

const NEW_LANGS = ["ta-IN", "gu-IN", "te-IN", "kn-IN", "ml-IN"] as const;

describe("detectLang: Indic scripts", () => {
  it.each([
    ["ta-IN", "டாக்டர், மூணு நாளா காய்ச்சல் இருக்கு"],
    ["gu-IN", "ડૉક્ટર, ત્રણ દિવસથી તાવ છે"],
    ["te-IN", "డాక్టర్, రెండు రోజులుగా జ్వరం ఉంది"],
    ["kn-IN", "ಡಾಕ್ಟರ್, ನಾಲ್ಕು ದಿನದಿಂದ ತುಂಬಾ ಜ್ವರ"],
    ["ml-IN", "ഡോക്ടർ, അഞ്ചു ദിവസമായി പനി ഉണ്ട്"],
  ] as const)("%s", (lang, text) => {
    expect(detectLang(text).lang).toBe(lang);
  });

  it("is not flipped by Latin words mixed into a native line", () => {
    expect(detectLang("Doctor ನಾಲ್ಕು ದಿನದಿಂದ ಜ್ವರ, Dolo 650 ತೆಗೆದುಕೊಂಡೆ").lang).toBe("kn-IN");
    expect(detectLang("Doctor, எனக்கு 3 நாளா fever").lang).toBe("ta-IN");
  });

  it("keeps English and Devanagari behaviour", () => {
    expect(detectLang("Doctor, fever for four days").lang).toBe("en-IN");
    expect(detectLang("मला ताप आहे").lang).toBe("mr-IN");
    expect(detectLang("मुझे बुखार है").lang).toBe("hi-IN");
  });
});

describe("normalize: Indic number words, digits and day units", () => {
  it("maps number words + agglutinated day suffixes to canonical 'N unit'", () => {
    expect(normalize("ನಾಲ್ಕು ದಿನದಿಂದ")).toContain("4 ದಿನ");
    expect(normalize("ரெண்டு நாளா")).toBe("2 நாள்");
    expect(normalize("రెండు రోజులుగా")).toBe("2 రోజు");
    expect(normalize("ત્રણ દિવસથી")).toBe("3 દિવસ");
    expect(normalize("അഞ്ചു ദിവസമായി")).toBe("5 ദിവസം");
  });

  it("handles more suffix forms", () => {
    expect(normalize("மூணு நாட்களாக")).toBe("3 நாள்");
    expect(normalize("మూడు రోజుల నుంచి")).toBe("3 రోజు");
    expect(normalize("ಮೂರು ದಿನಗಳಿಂದ")).toBe("3 ದಿನ");
    expect(normalize("രണ്ട് ദിവസങ്ങളായി")).toBe("2 ദിവസം");
    expect(normalize("બે દિવસો")).toBe("2 દિવસ");
  });

  it("maps 'a/one' articles only before a unit word", () => {
    expect(normalize("ஒரு நாளா")).toBe("1 நாள்");
    expect(normalize("ഒരു ആഴ്ച")).toBe("1 ആഴ്ച");
    expect(normalize("ஒரு டாக்டர்")).toBe("ஒரு டாக்டர்");
  });

  it("maps native digits to ASCII", () => {
    expect(normalize("௩ நாளா")).toBe("3 நாள்");
    expect(normalize("૫ દિવસથી")).toBe("5 દિવસ");
    expect(normalize("౪ రోజులుగా")).toBe("4 రోజు");
    expect(normalize("೩ ದಿನದಿಂದ")).toBe("3 ದಿನ");
    expect(normalize("൨ ദിവസമായി")).toBe("2 ദിവസം");
  });

  it("keeps Malayalam chillu letters intact (including old ZWJ-style chillus)", () => {
    expect(normalize("ഡോക്ടർ")).toBe("ഡോക്ടർ");
    expect(normalize("ദിവസങ്ങൾ")).toBe("ദിവസം");
    expect(normalize("ന്‍")).toBe("ൻ");
  });
});

describe("detectSpeaker: Indic scripts", () => {
  it("doctor questions", () => {
    expect(detectSpeaker("ತಲೆನೋವು ಇದೆಯಾ? ಕಣ್ಣಿನ ಹಿಂದೆ ನೋವು ಇದೆಯಾ?")).toBe("doctor");
    expect(detectSpeaker("జ్వరం ఉందా? ఆయాసం ఉందా?")).toBe("doctor");
    expect(detectSpeaker("തലവേദന ഉണ്ടോ")).toBe("doctor");
    expect(detectSpeaker("தலைவலி இருக்கா")).toBe("doctor");
    expect(detectSpeaker("કેટલા દિવસથી તાવ છે")).toBe("doctor");
  });

  it("patient answers", () => {
    expect(detectSpeaker("ಇಲ್ಲ ಡಾಕ್ಟರ್, ಅಂಥದ್ದೇನೂ ಇಲ್ಲ.")).toBe("patient");
    expect(detectSpeaker("டாக்டர், எனக்கு காய்ச்சல்")).toBe("patient");
    expect(detectSpeaker("ડૉક્ટર, મને તાવ છે")).toBe("patient");
    expect(detectSpeaker("എനിക്ക് പനി ഉണ്ട്")).toBe("patient");
    expect(detectSpeaker("నాకు జ్వరం")).toBe("patient");
  });
});

describe("commands: Indic scripts and English answers", () => {
  it("new patient", () => {
    for (const p of [
      "நியூ பேஷண்ட்",
      "புது நோயாளி",
      "న్యూ పేషెంట్",
      "కొత్త పేషెంట్",
      "ನ್ಯೂ ಪೇಷೆಂಟ್",
      "ಹೊಸ ರೋಗಿ",
      "ന്യൂ പേഷ്യന്റ്",
      "പുതിയ രോഗി",
      "ન્યૂ પેશન્ટ",
      "નવો દર્દી",
    ]) {
      expect(detectCommand(p)?.type, p).toBe("new_patient");
    }
  });

  it("write parchi transliterations start dictation", () => {
    for (const p of ["ரைட் பர்ச்சி", "రైట్ పర్చి", "ರೈಟ್ ಪರ್ಚಿ", "റൈറ്റ് പർച്ചി", "રાઈટ પરચી"]) {
      expect(detectCommand(p)?.type, p).toBe("start_dictation");
    }
  });

  it("yes / no words answer a spoken question", () => {
    for (const p of ["ஆமா", "சரி", "అవును", "సరే", "ಹೌದು", "ಸರಿ", "അതെ", "ശരി", "હા", "બરાબર"]) {
      expect(resolveFindingAnswer(p)?.decision, p).toBe("accept");
    }
    for (const p of ["வேண்டாம்", "వద్దు", "ಬೇಡ", "വേണ്ട", "નહીં", "રહેવા દો"]) {
      expect(resolveFindingAnswer(p)?.decision, p).toBe("override");
    }
  });

  it("a bare native yes does not crash resolveByVoice", () => {
    expect(resolveByVoice("ಹೌದು", [])).toBeNull();
    expect(resolveByVoice("అవును, Dolo 650", [])).toBeNull();
  });

  it("English doctor answers still work", () => {
    expect(resolveFindingAnswer("Yes, drop it.")?.decision).toBe("accept");
    expect(resolveFindingAnswer("Yes, change it.")?.decision).toBe("accept");
    expect(resolveFindingAnswer("Override because tonsils have pus.")).toEqual({
      decision: "override",
      reason: "tonsils have pus",
    });
    expect(detectCommand("Delete line 2.")).toEqual({ type: "delete_line", line: 2, lines: [2] });
    expect(detectCommand("Add Tab Azithral 500 OD for 3 days after food.")?.type).toBe("add");
  });
});

describe("language plumbing", () => {
  const ROW = {
    id: "r1",
    line: 1,
    drugId: "dolo-650",
    rawText: "dolo 650 tds 3 days",
    form: "Tab",
    brand: "Dolo 650",
    generic: "Paracetamol 650mg",
    strengthMg: 650,
    frequency: "TDS",
    durationDays: 3,
    meal: "after_food",
    brandPriceInr: 30,
    genericPriceInr: 8,
    confidence: 1,
  } as unknown as WorkflowState["rows"][number];

  const state = (lang: LangCode): WorkflowState => {
    const base = createInitialState();
    return {
      ...base,
      stage: "COMMITTED",
      committedAt: 1_700_000_000_000,
      rows: [ROW],
      symptoms: [
        { id: "s1", key: "fever", term: "Fever", source: "x", negated: false, firstSeenTs: 0 },
      ],
      patient: { ...base.patient, name: "Sunita Patil", lang },
    };
  };

  it("schema, explain codec and commit prompt know every language", () => {
    for (const l of NEW_LANGS) {
      expect(LangCodeSchema.safeParse(l).success).toBe(true);
      expect(explainLangFor(l)).not.toBe("en");
      expect(EXPLAIN_LANG[explainLangFor(l)]).toBe(l);
    }
    expect(commitPrompt("kn-IN")).toBe(
      "Prescription synced. Family instructions are ready in Kannada.",
    );
    expect(commitPrompt("gu-IN")).toContain("Gujarati");
    expect(commitPrompt("te-IN")).toContain("Telugu");
    expect(commitPrompt("ml-IN")).toContain("Malayalam");
  });

  it.each([
    ["ta-IN", /[஀-௿]/g, "வணக்கம் Sunita Patil, உங்கள் மருந்துகள்:"],
    ["gu-IN", /[઀-૿]/g, "નમસ્તે Sunita Patil, તમારી દવાઓ:"],
    ["te-IN", /[ఀ-౿]/g, "నమస్కారం Sunita Patil, మీ మందులు:"],
    ["kn-IN", /[ಀ-೿]/g, "ನಮಸ್ಕಾರ Sunita Patil, ನಿಮ್ಮ ಔಷಧಿಗಳು:"],
    ["ml-IN", /[ഀ-ൿ]/g, "നമസ്കാരം Sunita Patil, നിങ്ങളുടെ മരുന്നുകൾ:"],
  ] as const)("whatsapp message is bilingual for %s", (lang, script, greeting) => {
    const ctx = { clinicName: "Clinic", doctorName: "Dr. A" };
    const msg = buildWhatsAppMessage(state(lang), ctx);
    expect(msg).toContain("Namaste Sunita Patil, your medicines:");
    expect(msg).toContain(greeting);
    expect(msg).toContain("Follow up if fever persists");
    expect(msg.match(script)?.length).toBeGreaterThan(20);
    const layout = buildWhatsAppLayout(state(lang), {
      ...ctx,
      explainUrl: "https://x/explain#p=a",
    });
    expect(layout.bilingual).toBe(true);
    expect(layout.rows.every((r) => r.regional !== null)).toBe(true);
  });
});
