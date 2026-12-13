import { describe, expect, it } from "vitest";
import type { TranscriptLine } from "@/lib/clinical/types";
import { createInitialState } from "../initial";
import { workflowReducer } from "../reducer";
import type { WorkflowState } from "../types";

/** Live-mic lines, as the cockpit feeds them (no speaker hint). */
function say(
  state: WorkflowState,
  text: string,
  now: number,
  lang: TranscriptLine["lang"] = "en-IN",
): WorkflowState {
  let s = state;
  if (s.effects.length > 0)
    s = workflowReducer(s, { type: "ACK_EFFECTS", ids: s.effects.map((e) => e.id) });
  if (s.askedEffectId && s.answerOpenAt === null)
    s = workflowReducer(s, { type: "ANSWER_WINDOW_OPEN", effectId: s.askedEffectId, now });
  const line: TranscriptLine = { id: `l${now}`, speaker: "doctor", text, lang, ts: now };
  return workflowReducer(s, { type: "UTTERANCE", line, source: "mic" });
}

const said = (s: WorkflowState) => s.effects.flatMap((e) => (e.type === "speak" ? [e.text] : []));
const drugs = (s: WorkflowState) => s.rows.map((r) => r.drugId);

/** A three-line parchi: Dolo, Brufen, Pan 40. */
function threeLines(): { s: WorkflowState; now: number } {
  let now = 5_000_000;
  let s = workflowReducer(createInitialState(), { type: "NEW_PATIENT", now });
  s = say(s, "Write parchi", (now += 3000));
  s = say(
    s,
    "Tab Dolo 650 TDS for 3 days after food. Tab Brufen 400 BD for 3 days after food. Tab Pan 40 OD for 5 days before food.",
    (now += 3000),
  );
  return { s, now };
}

/** Marathi patient, English doctor, parchi synced. */
function synced(): { s: WorkflowState; now: number } {
  let now = 7_000_000;
  let s = workflowReducer(createInitialState(), { type: "NEW_PATIENT", now });
  s = say(s, "डॉक्टर, मला चार दिवसांपासून खूप ताप आहे.", (now += 3000), "mr-IN");
  s = say(s, "Write parchi", (now += 3000));
  s = say(s, "Tab Dolo 650 TDS for 3 days after food.", (now += 3000));
  s = say(s, "Done parchi", (now += 3000));
  if (s.stage === "REVIEW") s = say(s, "Confirm", (now += 3000));
  return { s, now };
}
const last = (s: WorkflowState) => s.transcript[s.transcript.length - 1];

function asked(): { s: WorkflowState; now: number } {
  let now = 8_000_000;
  let s = workflowReducer(createInitialState(), { type: "NEW_PATIENT", now });
  s = say(s, "Write parchi", (now += 3000));
  s = say(s, "Tab Dolo 650 TDS for 3 days after food.", (now += 3000));
  s = say(s, "Tab Panto 40 OD for 5 days before food.", (now += 3000));
  return { s, now };
}

describe("voice delete", () => {
  it("starts from three lines", () => {
    expect(drugs(threeLines().s)).toEqual(["dolo-650", "brufen-400", "pan-40"]);
  });

  it("deletes every line that exists in 'Delete line 5, 4, 3, and 1' and says so", () => {
    const { s, now } = threeLines();
    const next = say(s, "Delete line 5, 4, 3, and 1.", now + 3000);
    expect(drugs(next)).toEqual(["brufen-400"]);
    expect(next.rows[0]?.line).toBe(1);
    expect(said(next)[0]).toBe("Deleted lines 1 and 3. There are no lines 5 and 4.");
  });

  it("deletes a list without the word 'line'", () => {
    const { s, now } = threeLines();
    const next = say(s, "Delete 1 and 3.", now + 3000);
    expect(drugs(next)).toEqual(["brufen-400"]);
  });

  it("says when no requested line exists, and changes nothing", () => {
    const { s, now } = threeLines();
    const next = say(s, "Delete line 7.", now + 3000);
    expect(drugs(next)).toEqual(drugs(s));
    expect(said(next)).toEqual(["There is no line 7. The parchi has 3 lines."]);
  });

  it("asks which line when no number is given", () => {
    const { s, now } = threeLines();
    const next = say(s, "Delete the line.", now + 3000);
    expect(drugs(next)).toEqual(drugs(s));
    expect(said(next)).toEqual(["Which line? Say, delete line 2."]);
  });

  it("removes a medicine by name and says so", () => {
    const { s, now } = threeLines();
    const next = say(s, "Remove ibuprofen.", now + 3000);
    expect(drugs(next)).toEqual(["dolo-650", "pan-40"]);
    expect(said(next)[0]).toMatch(/^Removed Brufen/);
  });

  it("says a named medicine is not on the parchi, and never adds it", () => {
    const { s, now } = threeLines();
    const next = say(s, "Remove azithromycin.", now + 3000);
    expect(drugs(next)).toEqual(drugs(s));
    expect(said(next)).toEqual(["Azithromycin is not on the parchi."]);
  });

  it("reopens a synced parchi for a spoken delete", () => {
    const { s, now } = threeLines();
    let done = say(s, "Done parchi", now + 3000);
    if (done.stage === "REVIEW") done = say(done, "Confirm", now + 6000);
    expect(done.stage).toBe("COMMITTED");
    const next = say(done, "Delete line 2.", now + 9000);
    expect(next.stage).not.toBe("COMMITTED");
    expect(drugs(next)).toEqual(["dolo-650", "pan-40"]);
    expect(said(next)[0]).toBe("Deleted line 2.");
  });

  it("still only logs ordinary speech after sync", () => {
    const { s, now } = threeLines();
    let done = say(s, "Done parchi", now + 3000);
    if (done.stage === "REVIEW") done = say(done, "Confirm", now + 6000);
    const next = say(done, "Thank you, take care.", now + 9000);
    expect(next.stage).toBe("COMMITTED");
    expect(drugs(next)).toEqual(drugs(done));
  });

  it("removes Ibuprofen by name while an unknown medicine is on hold", () => {
    let now = 6_000_000;
    let s = workflowReducer(createInitialState(), { type: "NEW_PATIENT", now });
    s = say(s, "Write parchi", (now += 3000));
    s = say(
      s,
      "Tab Dolo 650 TDS for 3 days after food Tab Ibuprofen 400 TDS for 3 days after food Tab Anto 40 OD for 5 days after food",
      (now += 3000),
    );
    expect(drugs(s)).toContain("brufen-400");
    const next = say(s, "Remove ibuprofen.", (now += 3000));
    expect(drugs(next)).not.toContain("brufen-400");
  });

  describe("after Done", () => {
    it("starts synced with a Marathi patient", () => {
      const { s } = synced();
      expect(s.stage).toBe("COMMITTED");
      expect(s.patient.lang).toBe("mr-IN");
    });

    it("'Reopen parchi.' reopens, says so, and is the doctor's line", () => {
      const { s, now } = synced();
      const next = say(s, "Reopen parchi.", now + 3000);
      expect(next.stage).toBe("DICTATING");
      expect(said(next)).toEqual(["Parchi reopened. Go ahead, doctor."]);
      expect(last(next)?.speaker).toBe("doctor");
      expect(drugs(next)).toEqual(["dolo-650"]);
    });

    it("'Suggest CBC and dengue NS1 test' reopens and adds both tests", () => {
      const { s, now } = synced();
      const next = say(s, "suggest CBC and dengue NS1 test", now + 3000);
      expect(next.stage).not.toBe("COMMITTED");
      expect(next.labs.map((l) => l.name).join(" ")).toMatch(/CBC/);
      expect(next.labs.map((l) => l.name).join(" ")).toMatch(/NS1/);
      expect(last(next)?.speaker).toBe("doctor");
    });

    it("labels other English lines as the doctor's, and keeps the parchi synced", () => {
      const { s, now } = synced();
      const next = say(s, "Drink water and come back if it gets worse.", now + 3000);
      expect(next.stage).toBe("COMMITTED");
      expect(last(next)?.speaker).toBe("doctor");
    });

    it("logs the patient's Marathi as the patient's, still synced", () => {
      const { s, now } = synced();
      const next = say(s, "धन्यवाद डॉक्टर, मी तीन दिवसांनी परत येतो.", now + 3000, "mr-IN");
      expect(next.stage).toBe("COMMITTED");
      expect(last(next)?.speaker).toBe("patient");
    });
  });

  describe("the Pan 40 / Pan-D 40 question", () => {
    it("asks", () => {
      const { s } = asked();
      expect(s.stage).toBe("SAFETY_HOLD");
      expect(said(s).join(" ")).toMatch(/Pan-D 40/);
    });

    it.each([
      "Yes, use Pan-D 40.",
      "Pan-D 40.",
      "Replace Pan 40 with Pan-D 40.",
      "Change it to Pan-D 40.",
      "I meant Pan-D 40.",
    ])("takes '%s' as the answer", (t) => {
      const { s, now } = asked();
      const next = say(s, t, now + 3000);
      expect(next.rows.map((r) => r.brand)).toEqual(["Dolo 650", "Pan-D 40"]);
      expect(next.stage).not.toBe("SAFETY_HOLD");
    });

    it("'Delete Pan 40.' deletes it instead of answering 'Pan 40'", () => {
      const { s, now } = asked();
      const next = say(s, "Delete Pan 40.", now + 3000);
      expect(next.rows.map((r) => r.brand)).toEqual(["Dolo 650"]);
      expect(said(next)).toEqual(["Removed Pan 40."]);
    });
  });

  it("'Remove Dolo 650' removes it by name; 'Delete 2' is still a line", () => {
    const { s, now } = threeLines();
    expect(drugs(say(s, "Remove Dolo 650.", now + 3000))).toEqual(["brufen-400", "pan-40"]);
    expect(drugs(say(s, "Delete 2.", now + 3000))).toEqual(["dolo-650", "pan-40"]);
  });
});
