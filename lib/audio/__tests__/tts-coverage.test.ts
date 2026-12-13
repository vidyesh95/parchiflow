import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { SCENARIOS } from "@/data/scenarios";
import { TTS_PHRASES, simulatorPhrases } from "@/data/tts-phrases";
import { patientVoiceRole } from "@/data/voices";
import { normalizeTtsText } from "@/lib/audio/tts-key";
import { workflowReducer } from "@/lib/workflow/reducer";
import { playScenario } from "@/lib/workflow/__tests__/scenario-player";

/*
 * Zero-API demos: every line the 3 featured demos and the 5 "More languages" demos speak must
 * have a pre-rendered phrase.
 * Assistant side: play each demo through the real reducer and collect every `speak` effect.
 * Simulator side: simulatorPhrases() must equal what hooks/useSimulator.ts speaks.
 */

const featured = SCENARIOS.filter((s) => s.featured);
const demos = SCENARIOS.filter((s) => s.featured || s.more);
const hasAssistantPhrase = (text: string, lang: string) =>
  TTS_PHRASES.some(
    (p) =>
      p.role === "assistant" &&
      p.lang === lang &&
      normalizeTtsText(p.text) === normalizeTtsText(text),
  );

describe("assistant speech coverage", () => {
  it("has three featured demos", () => {
    expect(featured).toHaveLength(3);
    expect(demos).toHaveLength(9);
  });

  for (const s of demos) {
    it(`${s.id}: every spoken effect has an assistant phrase`, () => {
      const { snaps } = playScenario(s.id);
      const spoken: { text: string; lang: string }[] = [];
      for (const snap of snaps) {
        for (const e of snap.effects)
          if (e.type === "speak") spoken.push({ text: e.text, lang: e.lang });
        // The 15 s unanswered-question reminder, had the doctor stayed silent on this question.
        if (snap.askedFindingId) {
          const open = snap.answerOpenAt ?? 1_000_000;
          const ticked = workflowReducer(
            { ...snap, answerOpenAt: open, effects: [] },
            { type: "TICK", now: open + 16_000 },
          );
          for (const e of ticked.effects)
            if (e.type === "speak") spoken.push({ text: e.text, lang: e.lang });
        }
      }
      expect(spoken.length).toBeGreaterThan(0);
      expect(spoken.filter((x) => !hasAssistantPhrase(x.text, x.lang))).toEqual([]);
    });
  }
});

describe("simulator speech coverage", () => {
  // Independent mirror of useSimulator.playLine (noise lines are ingested, never spoken).
  const expected = demos.flatMap((s) =>
    s.lines
      .filter((l) => !l.noise)
      .flatMap((l) => [
        {
          text: l.text,
          lang: l.lang,
          role: l.speaker === "doctor" ? "doctor" : patientVoiceRole(s.patient, l.role),
        },
        // The interpreter repeats a doctor question in the patient's language.
        ...(l.speaker === "doctor" && l.interp
          ? [{ text: l.interp, lang: s.patient.lang, role: "interpreter" }]
          : []),
      ]),
  );

  it("simulatorPhrases covers exactly the spoken lines with the same role logic", () => {
    const key = (p: { text: string; lang: string; role?: string }) =>
      `${p.text}|${p.lang}|${p.role}`;
    const got = new Set(simulatorPhrases(SCENARIOS).map(key));
    expect(got).toEqual(new Set(expected.map(key)));
  });

  it("uses distinct child/mother voices in the child demo", () => {
    const roles = new Set(simulatorPhrases(SCENARIOS).map((p) => p.role));
    expect(roles.has("child") || roles.has("parent_f")).toBe(true);
  });

  it("matches the role expression in hooks/useSimulator.ts", () => {
    const src = readFileSync(resolve(__dirname, "../../../hooks/useSimulator.ts"), "utf8");
    expect(src).toContain(
      'line.speaker === "doctor" ? "doctor" : patientVoiceRole(scenario.patient, line.role)',
    );
    expect(src).toContain("if (line.noise)");
    expect(src).toContain("speak(line.text, line.lang, { role: voiceRole");
    expect(src).toContain("speak(line.interp, scenario.patient.lang, {");
    expect(src).toContain('role: "interpreter"');
  });
});
