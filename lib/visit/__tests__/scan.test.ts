import { describe, expect, it } from "vitest";
import { visitCodeFromVisit } from "../codec";
import { SAMPLE_VISIT } from "../sample";
import { classifyScan, decodeQrFromSource } from "../scan";

describe("classifyScan", () => {
  it("recognises a visit code, with whitespace and CRLF from a USB scanner", () => {
    const code = visitCodeFromVisit(SAMPLE_VISIT);
    const r = classifyScan(`${code}\r\n`);
    expect(r).toMatchObject({ kind: "visit", visit: { name: "Aarav Joshi" } });
  });

  it("recognises the family explainer link", () => {
    expect(classifyScan("https://parchiflow.example/explain#p=abc&l=mr-IN").kind).toBe("family");
    expect(classifyScan("http://localhost:3000/explain#p=1").kind).toBe("family");
  });

  it("treats a damaged PFV1 code and anything else as other", () => {
    expect(classifyScan("PFV1.garbage").kind).toBe("other");
    expect(classifyScan("PFV1.").kind).toBe("other");
    expect(classifyScan("https://example.com").kind).toBe("other");
    expect(classifyScan("").kind).toBe("other");
  });
});

describe("decodeQrFromSource", () => {
  it("never throws on an unusable source", async () => {
    expect(await decodeQrFromSource(null as never)).toBeNull();
    expect(await decodeQrFromSource({ width: 0, height: 0 } as never)).toBeNull();
  });
});

describe("a code inside a forwarded WhatsApp message", () => {
  it("finds and classifies the code in surrounding text", async () => {
    const { findVisitCode, visitCodeFromVisit } = await import("../codec");
    const { SAMPLE_VISIT } = await import("../sample");
    const code = visitCodeFromVisit(SAMPLE_VISIT);
    const message = `*Shree Sai Clinic*\nNamaste Aarav Joshi,\n\nAt your next visit, show this message (or the paper) to the doctor. Follow-up code:\n${code}\n   पुढच्या भेटीत हा मेसेज दाखवा.\n\n_Generated via ParchiFlow_`;
    expect(findVisitCode(message)).toBe(code);
    expect(classifyScan(message).kind).toBe("visit");
    expect(findVisitCode("tab dolo 650 tds")).toBeNull();
  });
});
