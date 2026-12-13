import { describe, expect, it } from "vitest";
import { downsampleLinear, floatTo16BitPCM, int16ToBase64 } from "@/lib/audio/pcm16";

describe("floatTo16BitPCM", () => {
  it("scales and clamps to the int16 range", () => {
    const out = floatTo16BitPCM(new Float32Array([0, 1, -1, 2, -2, 0.5]));
    expect(Array.from(out)).toEqual([
      0,
      0x7fff,
      -0x8000,
      0x7fff,
      -0x8000,
      Math.trunc(0.5 * 0x7fff),
    ]);
  });
});

describe("downsampleLinear", () => {
  it("48k -> 16k yields a third of the samples", () => {
    const out = downsampleLinear(new Float32Array(4800).fill(0.25), 48000);
    expect(out.length).toBe(1600);
    expect(out[10]).toBeCloseTo(0.25);
  });

  it("interpolates a ramp", () => {
    const ramp = Float32Array.from({ length: 30 }, (_, i) => i);
    const out = downsampleLinear(ramp, 48000, 16000);
    expect(out[1]).toBeCloseTo(3);
  });

  it("returns the input unchanged at the target rate", () => {
    const f = new Float32Array(10);
    expect(downsampleLinear(f, 16000)).toBe(f);
  });
});

describe("int16ToBase64", () => {
  it("round-trips little-endian bytes", () => {
    const src = new Int16Array([0, 1, -1, 32767, -32768, 1234]);
    const b64 = int16ToBase64(src);
    const bytes = Buffer.from(b64, "base64");
    expect(bytes.length).toBe(src.length * 2);
    const back = new Int16Array(bytes.buffer, bytes.byteOffset, src.length);
    expect(Array.from(back)).toEqual(Array.from(src));
  });

  it("handles a full 100 ms chunk", () => {
    expect(Buffer.from(int16ToBase64(new Int16Array(1600)), "base64").length).toBe(3200);
  });
});
