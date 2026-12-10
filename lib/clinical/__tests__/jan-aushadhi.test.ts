import { describe, expect, it } from "vitest";
import { janAushadhiLabel } from "@/lib/clinical/jan-aushadhi";

const s = (saved: number) => ({ brandTotal: saved * 2, genericTotal: saved, saved, pct: 50 });

describe("janAushadhiLabel", () => {
  it("shows the rupee saving when savings are positive", () => {
    expect(janAushadhiLabel(s(1234.4))).toBe("Show Jan Aushadhi (save ₹1,234)");
  });

  it("uses en-IN grouping for lakh-scale amounts", () => {
    expect(janAushadhiLabel(s(125000))).toBe("Show Jan Aushadhi (save ₹1,25,000)");
  });

  it("shows the plain label when there is no saving", () => {
    expect(janAushadhiLabel(s(0))).toBe("Show Jan Aushadhi");
  });

  it("shows the plain label when savings are unavailable", () => {
    expect(janAushadhiLabel(null)).toBe("Show Jan Aushadhi");
  });
});
