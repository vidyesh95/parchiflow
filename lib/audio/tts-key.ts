/**
 * Isomorphic TTS cache key (server route, browser client, prewarm script).
 *
 * No crypto.subtle on purpose: it is undefined on plain-http LAN origins (judges'
 * phones hitting http://192.168.x.x). FNV-1a 64-bit, computed on two 32-bit halves
 * so it needs neither BigInt literals nor a Node import.
 *
 * Self-contained (no `@/` imports) so `node --experimental-strip-types` can load it.
 */
// @ts-ignore TS5097: plain node needs the explicit .ts extension
import { CAST_VERSION } from "../../data/voices.ts";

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

/**
 * Cache key. With a `role` the key is fnv(text|lang|role|cast-vN): the cast (not the `voice`
 * param) picks provider/voice, and bumping CAST_VERSION invalidates every role-keyed file.
 * Without a role the legacy formula is kept so existing prewarmed files still resolve.
 * The key is always over the ORIGINAL text (a Gemini style prefix is never part of it).
 */
export function ttsCacheKey(req: {
  text: string;
  lang: string;
  voice?: string;
  role?: string;
}): string {
  const text = normalizeTtsText(req.text);
  if (req.role) return fnv1a64Hex(`${text}|${req.lang}|${req.role}|cast-v${CAST_VERSION}`);
  return fnv1a64Hex(`${text}|${req.lang}|${req.voice || DEFAULT_TTS_VOICE}|${KEY_VERSION}`);
}
