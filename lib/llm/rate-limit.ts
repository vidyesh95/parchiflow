/**
 * In-memory sliding-window rate limiter for the optional Gemini endpoint.
 * Best-effort only (per server instance); pruning happens lazily on check.
 */

const IP_LIMIT = 20;
const IP_WINDOW_MS = 60_000;
const DEFAULT_GLOBAL_LIMIT = 300;
const GLOBAL_WINDOW_MS = 3_600_000;
const PRUNE_INTERVAL_MS = 30_000;
const MAX_TRACKED_IPS = 5_000;

const perIp = new Map<string, number[]>();
let globalHits: number[] = [];
let lastPrune = 0;

function pruneWindow(hits: number[], cutoff: number): number[] {
  let i = 0;
  while (i < hits.length && hits[i] <= cutoff) i++;
  return i === 0 ? hits : hits.slice(i);
}

function pruneAll(now: number): void {
  lastPrune = now;
  const cutoff = now - IP_WINDOW_MS;
  for (const [ip, hits] of perIp) {
    const kept = pruneWindow(hits, cutoff);
    if (kept.length === 0) perIp.delete(ip);
    else if (kept !== hits) perIp.set(ip, kept);
  }
  // Hard cap against key-spraying: drop oldest entries (Map preserves insertion order).
  if (perIp.size > MAX_TRACKED_IPS) {
    let excess = perIp.size - MAX_TRACKED_IPS;
    for (const ip of perIp.keys()) {
      if (excess-- <= 0) break;
      perIp.delete(ip);
    }
  }
}

/**
 * Gemini calls allowed per hour across all endpoints. `GEMINI_HOURLY_LIMIT` raises it on a paid key
 * (e.g. 1500 for a busy demo day); unset or invalid keeps 300. Clamped to 50–5000.
 */
export function globalHourlyLimit(): number {
  const raw = Number.parseInt((process.env.GEMINI_HOURLY_LIMIT ?? "").trim(), 10);
  if (!Number.isFinite(raw)) return DEFAULT_GLOBAL_LIMIT;
  return Math.min(5000, Math.max(50, raw));
}

/** First entry of `x-forwarded-for`, else "anon". */
export function getClientIp(headers: Headers): string {
  const first = headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return first ? first : "anon";
}

/**
 * Records a hit and returns whether it is allowed. Rejected requests are not
 * recorded, so a throttled client recovers as soon as old hits age out.
 */
export function checkRateLimit(ip: string, now: number): boolean {
  if (now - lastPrune >= PRUNE_INTERVAL_MS) pruneAll(now);

  globalHits = pruneWindow(globalHits, now - GLOBAL_WINDOW_MS);
  if (globalHits.length >= globalHourlyLimit()) return false;

  const ipHits = pruneWindow(perIp.get(ip) ?? [], now - IP_WINDOW_MS);
  if (ipHits.length >= IP_LIMIT) {
    perIp.set(ip, ipHits);
    return false;
  }

  ipHits.push(now);
  perIp.set(ip, ipHits);
  globalHits.push(now);
  return true;
}

/** Test helper. */
export function resetRateLimit(): void {
  perIp.clear();
  globalHits = [];
  lastPrune = 0;
}
