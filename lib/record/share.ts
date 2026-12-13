import type { ConsultRecord } from "@/lib/contracts";
import { canonicalJson } from "./canonical";

/**
 * Share fragment: base64url(deflate-raw(canonicalJson(record))). When the
 * browser has no CompressionStream the fragment is "j." + base64url(JSON),
 * which any decoder can read ("." is not in the base64url alphabet).
 */
const PLAIN_PREFIX = "j.";

export function toBase64Url(bytes: Uint8Array): string {
  let bin = "";
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) {
    bin += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  }
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function fromBase64Url(s: string): Uint8Array {
  const b64 = s.replace(/-/g, "+").replace(/_/g, "/");
  const bin = atob(b64 + "=".repeat((4 - (b64.length % 4)) % 4));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function pipe(
  bytes: Uint8Array,
  stream: CompressionStream | DecompressionStream,
): Promise<Uint8Array> {
  const writer = stream.writable.getWriter();
  void writer.write(bytes as BufferSource).catch(() => undefined);
  void writer.close().catch(() => undefined);
  const buf = await new Response(stream.readable).arrayBuffer();
  return new Uint8Array(buf);
}

const hasCompression = () => typeof CompressionStream !== "undefined";
const hasDecompression = () => typeof DecompressionStream !== "undefined";

export async function encodeRecordFragment(
  rec: ConsultRecord,
  opts?: { forcePlain?: boolean },
): Promise<string> {
  const bytes = new TextEncoder().encode(canonicalJson(rec));
  if (opts?.forcePlain || !hasCompression()) return PLAIN_PREFIX + toBase64Url(bytes);
  return toBase64Url(await pipe(bytes, new CompressionStream("deflate-raw")));
}

/** Returns the record, or throws with a readable message. Shape is validated by verifyRecord, not here. */
export async function decodeRecordFragment(fragment: string): Promise<ConsultRecord> {
  let bytes: Uint8Array;
  if (fragment.startsWith(PLAIN_PREFIX)) {
    bytes = fromBase64Url(fragment.slice(PLAIN_PREFIX.length));
  } else {
    if (!hasDecompression())
      throw new Error("This browser cannot decompress verify links (DecompressionStream missing).");
    bytes = await pipe(fromBase64Url(fragment), new DecompressionStream("deflate-raw"));
  }
  const parsed: unknown = JSON.parse(new TextDecoder().decode(bytes));
  if (!parsed || typeof parsed !== "object" || !Array.isArray((parsed as ConsultRecord).events)) {
    throw new Error("Not a ParchiFlow consult record.");
  }
  return parsed as ConsultRecord;
}

/** Pulls the fragment out of `location.hash` ("#r=..."), or null. */
export function fragmentFromHash(hash: string): string | null {
  const m = /^#?(?:.*&)?r=([A-Za-z0-9_.-]+)/.exec(hash);
  return m ? m[1]! : null;
}
