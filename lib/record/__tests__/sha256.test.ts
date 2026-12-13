import { describe, expect, it } from "vitest";
import { sha256Hex, sha256HexJs } from "../sha256";

const EMPTY = "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855";
const ABC = "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad";
const LONG = "248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1";

describe("sha256", () => {
  it("pure-JS path matches known vectors", () => {
    expect(sha256HexJs("")).toBe(EMPTY);
    expect(sha256HexJs("abc")).toBe(ABC);
    expect(sha256HexJs("abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq")).toBe(LONG);
  });

  it("crypto.subtle path matches known vectors", async () => {
    expect(await sha256Hex("")).toBe(EMPTY);
    expect(await sha256Hex("abc")).toBe(ABC);
  });

  it("both paths agree on unicode and long inputs (padding boundaries)", async () => {
    const inputs = [
      "मुझे बुखार है",
      "😀 é",
      "a".repeat(55),
      "a".repeat(56),
      "a".repeat(64),
      "x".repeat(1000),
    ];
    for (const s of inputs) expect(sha256HexJs(s)).toBe(await sha256Hex(s));
  });

  it("falls back when crypto.subtle is unavailable", async () => {
    const original = Object.getOwnPropertyDescriptor(globalThis, "crypto");
    Object.defineProperty(globalThis, "crypto", { value: {}, configurable: true });
    try {
      expect(await sha256Hex("abc")).toBe(ABC);
    } finally {
      if (original) Object.defineProperty(globalThis, "crypto", original);
    }
  });
});
