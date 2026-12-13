/** Pure PCM helpers for the Gemini Live recognizer (no DOM). */

/** Float32 [-1, 1] -> Int16 little-endian-ready samples, clamped. */
export function floatTo16BitPCM(f32: Float32Array): Int16Array {
  const out = new Int16Array(f32.length);
  for (let i = 0; i < f32.length; i++) {
    const s = Math.max(-1, Math.min(1, f32[i]));
    out[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
  }
  return out;
}

/** Linear-interpolation resample. Returns the input unchanged when rates match. */
export function downsampleLinear(f32: Float32Array, inRate: number, outRate = 16000): Float32Array {
  if (inRate === outRate || f32.length === 0) return f32;
  const ratio = inRate / outRate;
  const outLen = Math.floor(f32.length / ratio);
  const out = new Float32Array(outLen);
  for (let i = 0; i < outLen; i++) {
    const pos = i * ratio;
    const i0 = Math.floor(pos);
    const i1 = Math.min(i0 + 1, f32.length - 1);
    const frac = pos - i0;
    out[i] = f32[i0] * (1 - frac) + f32[i1] * frac;
  }
  return out;
}

/** Base64 of the Int16 samples as little-endian bytes (browser and node). */
export function int16ToBase64(i16: Int16Array): string {
  // Int16Array byte order is platform order; every supported target is little-endian.
  const bytes = new Uint8Array(i16.buffer, i16.byteOffset, i16.byteLength);
  if (typeof btoa === "function") {
    let bin = "";
    const STEP = 0x8000;
    for (let i = 0; i < bytes.length; i += STEP) {
      bin += String.fromCharCode(...bytes.subarray(i, i + STEP));
    }
    return btoa(bin);
  }
  return Buffer.from(bytes).toString("base64");
}

/** Loudness of one PCM16 chunk in dBFS (-Infinity for digital silence). */
export function chunkDbfs(i16: Int16Array): number {
  if (i16.length === 0) return -Infinity;
  let sum = 0;
  for (let i = 0; i < i16.length; i++) {
    const v = i16[i]! / 0x8000;
    sum += v * v;
  }
  const rms = Math.sqrt(sum / i16.length);
  return rms > 0 ? 20 * Math.log10(rms) : -Infinity;
}
