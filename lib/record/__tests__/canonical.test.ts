import { describe, expect, it } from "vitest";
import { canonicalJson } from "../canonical";

describe("canonicalJson", () => {
  it("sorts keys recursively, no whitespace", () => {
    expect(canonicalJson({ b: 1, a: { d: [3, { z: 1, y: 2 }], c: null } })).toBe(
      '{"a":{"c":null,"d":[3,{"y":2,"z":1}]},"b":1}',
    );
  });

  it("is independent of key insertion order", () => {
    const x = { seq: 1, at: 5, data: { q: 1, a: "x" }, type: "t" };
    const y = { type: "t", data: { a: "x", q: 1 }, at: 5, seq: 1 };
    expect(canonicalJson(x)).toBe(canonicalJson(y));
  });

  it("keeps array order", () => {
    expect(canonicalJson([2, 1])).not.toBe(canonicalJson([1, 2]));
  });

  it("omits undefined object keys; array holes/undefined throw", () => {
    expect(canonicalJson({ a: 1, b: undefined })).toBe('{"a":1}');
    expect(() => canonicalJson([1, undefined])).toThrow(/canonicalJson/);
    expect(() => canonicalJson(undefined)).toThrow(/canonicalJson/);
  });

  it("throws on NaN, Infinity, functions, Date, bigint, symbol, Map", () => {
    expect(() => canonicalJson({ a: NaN })).toThrow(/canonicalJson/);
    expect(() => canonicalJson({ a: Infinity })).toThrow(/canonicalJson/);
    expect(() => canonicalJson({ a: () => 1 })).toThrow(/canonicalJson/);
    expect(() => canonicalJson({ a: new Date() })).toThrow(/canonicalJson/);
    expect(() => canonicalJson({ a: BigInt(1) })).toThrow(/canonicalJson/);
    expect(() => canonicalJson({ a: Symbol("x") })).toThrow(/canonicalJson/);
    expect(() => canonicalJson({ a: new Map() })).toThrow(/canonicalJson/);
  });

  it("-0 serialises like a JSON round trip", () => {
    expect(canonicalJson({ a: -0 })).toBe('{"a":0}');
  });

  it("is stable for Devanagari and survives a JSON round trip", () => {
    const v = { text: "मुझे बुखार है, पेट में दर्द", z: "ठीक है", a: ["दवा"] };
    const s = canonicalJson(v);
    expect(s).toBe('{"a":["दवा"],"text":"मुझे बुखार है, पेट में दर्द","z":"ठीक है"}');
    expect(canonicalJson(JSON.parse(JSON.stringify(v)))).toBe(s);
    expect(canonicalJson(JSON.parse(s))).toBe(s);
  });

  it("round-trips escapes", () => {
    const v = { t: 'quote " back \\ nl \n tab \t', e: "😀" };
    expect(canonicalJson(JSON.parse(canonicalJson(v)))).toBe(canonicalJson(v));
  });
});
