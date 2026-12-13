import { describe, expect, it } from "vitest";
import { detectCommand } from "@/lib/clinical";
import { normalize, normalizeForCommand } from "@/lib/clinical/normalize";

const LISTENING = { stage: "LISTENING", symptomCount: 1 } as const;

describe("tight START / DONE (any stage, no ctx)", () => {
  it.each([
    ["write prachi", "start_dictation"],
    ["light parchi", "start_dictation"],
    ["write parcha", "start_dictation"],
    ["write parche", "start_dictation"],
    ["रायट पर्ची", "start_dictation"],
    ["राइट प्राची", "start_dictation"],
    ["राइटपर्ची", "start_dictation"],
    ["writeparchi", "start_dictation"],
    ["Write Parchi.", "start_dictation"],
    ["ok write parchi now", "start_dictation"],
    ["write the parchi", "start_dictation"],
    ["write ek parchi", "start_dictation"],
    ["write prescription", "start_dictation"],
    ["start prescription", "start_dictation"],
    ["prescription likho", "start_dictation"],
    ["start dictation", "start_dictation"],
    ["write rx", "start_dictation"],
    ["done parchi", "done"],
    ["don parchi", "done"],
    ["dun parchi", "done"],
    ["parchi done", "done"],
    ["डन पर्ची", "done"],
    ["bas", "done"],
    ["that is all", "done"],
  ])("%s -> %s", (text, type) => {
    expect(detectCommand(text)?.type).toBe(type);
  });

  it.each([
    ["write prachi", "stage-agnostic"],
    ["light parchi", "stage-agnostic"],
  ])("%s fires in every stage", (text) => {
    for (const stage of ["IDLE", "LISTENING", "DICTATING", "REVIEW"] as const) {
      expect(detectCommand(text, { stage, symptomCount: 0 })?.type).toBe("start_dictation");
    }
  });
});

describe("loose START (only LISTENING with >= 1 symptom)", () => {
  const phrases = [
    "white party",
    "ride party",
    "write party",
    "write patchy",
    "light party",
    "right parcel",
    "राइट पार्टी",
  ];

  it.each(phrases)("%s fires with LISTENING + symptom", (text) => {
    expect(detectCommand(text, LISTENING)?.type).toBe("start_dictation");
  });

  it.each(phrases)("%s does NOT fire without ctx", (text) => {
    expect(detectCommand(text)?.type).not.toBe("start_dictation");
  });

  it.each(phrases)("%s does NOT fire with symptomCount 0", (text) => {
    expect(detectCommand(text, { stage: "LISTENING", symptomCount: 0 })?.type).not.toBe(
      "start_dictation",
    );
  });

  it.each(phrases)("%s does NOT fire while DICTATING", (text) => {
    expect(detectCommand(text, { stage: "DICTATING", symptomCount: 3 })?.type).not.toBe(
      "start_dictation",
    );
  });

  it.each(["IDLE", "REVIEW", "COUNTDOWN"] as const)("does NOT fire in %s", (stage) => {
    expect(detectCommand("write party", { stage, symptomCount: 2 })?.type).not.toBe(
      "start_dictation",
    );
  });
});

describe("loose DONE (only while DICTATING)", () => {
  it("done party / डन पार्टी", () => {
    expect(detectCommand("done party")).toBeNull();
    expect(detectCommand("done party", LISTENING)).toBeNull();
    expect(detectCommand("done party", { stage: "DICTATING" })).toEqual({ type: "done" });
    expect(detectCommand("डन पार्टी", { stage: "DICTATING" })).toEqual({ type: "done" });
  });
});

describe("negatives: crowd chatter and look-alikes", () => {
  it.each([
    "light party tonight",
    "let's go to the party",
    "write it down later",
    "don't write that",
    "do not write that",
    "I am done",
    "the parcel came",
    "right side pain",
    "light fever",
    "ride home",
    "haan bhai chalo party karte hai",
    "bas ek minute",
    "haan bas theek hai",
    "don't parchi",
    "white party tonight",
  ])("%s -> null", (text) => {
    expect(detectCommand(text)).toBeNull();
  });

  it.each(["don't write that", "I am done", "do not write that"])(
    "%s is never DONE/START with LISTENING ctx",
    (text) => {
      expect(detectCommand(text, LISTENING)).toBeNull();
    },
  );

  it("loose-gated phrases in chatter stay null without ctx", () => {
    expect(detectCommand("light party tonight")).toBeNull();
    expect(detectCommand("ride party")).toBeNull();
  });
});

describe("number words", () => {
  it("normalize still maps don -> 2 for dosing", () => {
    expect(normalize("don divas")).toBe("2 divas");
  });
  it("normalizeForCommand leaves number words alone", () => {
    expect(normalizeForCommand("don parchi")).toBe("don parchi");
    expect(normalizeForCommand("write ek parchi")).toBe("write ek parchi");
  });
  it("delete-line still understands spoken numbers", () => {
    expect(detectCommand("line two delete")).toEqual({ type: "delete_line", line: 2, lines: [2] });
  });
});

const ln = (...lines: number[]) => ({ type: "delete_line", line: lines[0], lines });

describe("delete line (multi-number, whole utterance)", () => {
  it.each([
    ["Delete line 5, 4, 3, and 1.", [5, 4, 3, 1]],
    ["delete lines 1 and 3", [1, 3]],
    ["delete the line 4", [4]],
    ["Delete line number 2", [2]],
    ["delete line one", [1]],
    ["Delete 9, 1, 4, 5 and 6", [9, 1, 4, 5, 6]],
    ["remove line 2", [2]],
    ["delete line 2 please", [2]],
    ["ok delete line 3 and 3", [3]],
    ["line 2 and 3 hatao", [2, 3]],
    ["line 2 delete", [2]],
    ["ओळ 2 काढा", [2]],
    ["लाइन 2 हटाओ", [2]],
    ["Delete tab and to line one", [1]],
  ])("%s", (text, lines) => {
    expect(detectCommand(text)).toEqual(ln(...lines));
  });

  it.each(["delete the line", "Delete line.", "line delete karo", "remove the line"])(
    "no number: %s",
    (text) => {
      expect(detectCommand(text)).toEqual({ type: "delete_line", line: 0, lines: [] });
    },
  );

  it.each([
    "Tab Dolo 650 TDS for 3 days",
    "line 2 tablet dolo",
    "Done parchi",
    "advised to delete nothing, Tab Dolo 650",
    "please remove the line from the report and send it to the lab tomorrow",
  ])("not a delete-line: %s", (text) => {
    expect(detectCommand(text)?.type).not.toBe("delete_line");
  });

  it("remove ibuprofen is delete_drug while editing and after commit", () => {
    for (const stage of ["SAFETY_HOLD", "COMMITTED"] as const) {
      expect(detectCommand("remove ibuprofen", { stage, itemCount: 3 })).toEqual({
        type: "delete_drug",
        name: "ibuprofen",
      });
    }
    expect(detectCommand("remove ibuprofen", { stage: "COMMITTED", itemCount: 0 })).toBeNull();
  });
});

describe("delete_line with a leading yes", () => {
  it("accepts 'haan, line 2 hatao' and 'yes, delete line 3'", () => {
    expect(detectCommand("Haan, line 2 hatao")).toMatchObject({ type: "delete_line", lines: [2] });
    expect(detectCommand("Yes, delete line 3.")).toMatchObject({ type: "delete_line", lines: [3] });
  });
});

describe("reopen by voice (after sync only)", () => {
  const C = { stage: "COMMITTED" as const, itemCount: 2 };
  it.each([
    "Reopen parchi",
    "reopen parchi.",
    "Reopen the prescription.",
    "Reopen.",
    "Ok, reopen the parchi please",
    "Open parchi again",
    "Edit the prescription",
    "Parchi phir se kholo",
    "parchi kholo",
    "पर्ची खोलो",
    "Parchi parat ughda",
  ])("%s", (t) => {
    expect(detectCommand(t, C)).toEqual({ type: "reopen" });
  });
  it.each([
    "Open your mouth",
    "Reopen the wound dressing",
    "The parchi is ready, reopen it tomorrow",
  ])("not: %s", (t) => {
    expect(detectCommand(t, C)?.type).not.toBe("reopen");
  });
  it("only after sync", () => {
    expect(detectCommand("Reopen parchi", { stage: "DICTATING", itemCount: 2 })?.type).not.toBe(
      "reopen",
    );
  });
});
