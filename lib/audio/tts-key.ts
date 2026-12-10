/**
 * Isomorphic TTS cache key (server route, browser client, prewarm script).
 *
 * No crypto.subtle on purpose: it is undefined on plain-http LAN origins (judges'
 * phones hitting http://192.168.x.x). FNV-1a 64-bit, computed on two 32-bit halves
 * so it needs neither BigInt literals nor a Node import.
 *
 * Self-contained (no `@/` imports) so `node --experimental-strip-types` can load it.
 */

/** Voice used when a request does not name one. Must match across client/server/prewarm. */
export const DEFAULT_TTS_VOICE = "Shivani";

const KEY_VERSION = "gnani-v3";

/** NFC, trim, collapse runs of whitespace. Devanagari NFC/NFD forms hash identically. */
export function normalizeTtsText(t: string): string {
  return t.normalize("NFC").replace(/\s+/g, " ").trim();
}

function fnv1a64Hex(input: string): string {
  const bytes = new TextEncoder().encode(input);
  // offset basis 0xcbf29ce484222325, prime 0x100000001b3 = 2^40 + 0x1b3
  let hi = 0xcbf29ce4;
  let lo = 0x84222325;
  for (let i = 0; i < bytes.length; i++) {
    lo = (lo ^ bytes[i]) >>> 0;
    const loMul = lo * 0x1b3; // < 2^41, exact in a double
    const carry = Math.floor(loMul / 0x100000000);
    const newLo = loMul >>> 0;
    const newHi = (hi * 0x1b3 + carry + lo * 256) >>> 0; // lo*256 == (lo << 40) high part
    hi = newHi;
    lo = newLo;
  }
  return hi.toString(16).padStart(8, "0") + lo.toString(16).padStart(8, "0");
}

export function ttsCacheKey(req: { text: string; lang: string; voice: string }): string {
  return fnv1a64Hex(`${normalizeTtsText(req.text)}|${req.lang}|${req.voice}|${KEY_VERSION}`);
}
