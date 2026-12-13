import { existsSync } from "node:fs";
import { resolve } from "node:path";
import QRCode from "qrcode";
import { describe, expect, it } from "vitest";
import { decodeVisit, visitCodeFromVisit } from "../codec";
import { SAMPLE_VISIT } from "../sample";

const PNG = resolve(import.meta.dirname, "../../../public/samples/visit-qr.png");
const code = visitCodeFromVisit(SAMPLE_VISIT);

describe("sample follow-up paper", () => {
  it("encodes to a code that decodes back to the same visit", () => {
    const back = decodeVisit(code);
    expect(back).not.toBeNull();
    expect(back).toMatchObject({
      name: "Aarav Joshi",
      age: 1,
      sex: "M",
      weightKg: 11,
      lang: "mr-IN",
      diagnosis: "Common cold",
      icd10: "J00",
    });
    expect(back?.meds.map((m) => m.drugId)).toEqual(["cpm-phenylephrine-drops"]);
    expect(code.length).toBeLessThanOrEqual(230);
  });

  // `pnpm sample:visit` sets SAMPLE_VISIT_WRITE and (re)generates the committed PNG.
  it.runIf(process.env.SAMPLE_VISIT_WRITE === "1")(
    "writes public/samples/visit-qr.png",
    async () => {
      await QRCode.toFile(PNG, code, { errorCorrectionLevel: "L", margin: 4, width: 600 });
      expect(existsSync(PNG)).toBe(true);
    },
  );

  it("the PNG is in public/samples", () => {
    expect(existsSync(PNG)).toBe(true);
  });
});
