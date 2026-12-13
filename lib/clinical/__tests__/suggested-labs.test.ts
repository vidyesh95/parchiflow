import { describe, expect, it } from "vitest";
import { parseDictation } from "../rx-parser";
import { suggestedTestsForTop } from "../suggested-labs";
import type { Differential, LabTest } from "../types";

const dengue: Differential = { id: "dengue", name: "Dengue Fever", likelihood: "high" };
const lab = (name: string, i = 0): LabTest => ({ id: `l${i}`, name, rawText: name });

describe("suggestedTestsForTop", () => {
  it("returns CBC + Dengue NS1 Antigen for a dengue differential, none ordered", () => {
    expect(suggestedTestsForTop([dengue], [])).toEqual([
      { name: "CBC", ordered: false },
      { name: "Dengue NS1 Antigen", ordered: false },
    ]);
  });

  it("uses only the top differential", () => {
    const viral: Differential = {
      id: "viral_pyrexia",
      name: "Viral Pyrexia",
      likelihood: "medium",
    };
    expect(suggestedTestsForTop([viral, dengue], []).map((t) => t.name)).toEqual(["CBC"]);
  });

  it("flags ordered tests case-insensitively", () => {
    const res = suggestedTestsForTop([dengue], [lab("cbc")]);
    expect(res).toEqual([
      { name: "CBC", ordered: true },
      { name: "Dengue NS1 Antigen", ordered: false },
    ]);
  });

  it("matches the real stored names from 'Advise CBC and Dengue NS1 test.'", () => {
    const labs = parseDictation("Advise CBC and Dengue NS1 test.", "en-IN").labs.map((l, i) => ({
      ...l,
      id: `l${i}`,
    }));
    expect(labs.map((l) => l.name)).toEqual(["CBC", "Dengue NS1 Antigen"]);
    expect(suggestedTestsForTop([dengue], labs).every((t) => t.ordered)).toBe(true);
  });

  it("matches short forms by containment", () => {
    expect(suggestedTestsForTop([dengue], [lab("NS1")])[1].ordered).toBe(true);
  });

  it("returns empty with no differential or unknown protocol", () => {
    expect(suggestedTestsForTop([], [lab("CBC")])).toEqual([]);
    expect(suggestedTestsForTop([{ id: "nope", name: "x", likelihood: "low" }], [])).toEqual([]);
  });
});
