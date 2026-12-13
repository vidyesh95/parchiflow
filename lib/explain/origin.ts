const DEFAULT_ORIGIN = "https://parchiflow.vercel.app";

/** localhost, loopback, *.local and RFC1918 private LAN addresses: unreachable from a patient's phone. */
export function isLocalHost(hostname: string): boolean {
  const h = hostname
    .trim()
    .toLowerCase()
    .replace(/^\[|\]$/g, "");
  if (h === "localhost" || h === "127.0.0.1" || h === "::1" || h === "0.0.0.0") return true;
  if (h.endsWith(".local") || h.endsWith(".localhost")) return true;
  const m = /^(\d{1,3})\.(\d{1,3})\.\d{1,3}\.\d{1,3}$/.exec(h);
  if (!m) return false;
  const a = Number(m[1]);
  const b = Number(m[2]);
  return a === 10 || a === 127 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31);
}

/**
 * Origin to embed in a QR / message. A phone scanning a QR minted on localhost or a LAN IP
 * cannot reach it, so local hosts fall back to the deployed origin.
 */
export function publicOrigin(): string {
  const configured = process.env.NEXT_PUBLIC_PUBLIC_ORIGIN || DEFAULT_ORIGIN;
  if (typeof window === "undefined") return configured;
  const { hostname, origin } = window.location;
  return isLocalHost(hostname) ? configured : origin;
}
