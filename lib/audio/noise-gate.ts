/**
 * Rolling-window peak noise gate.
 *
 * The Web Speech API reads the raw OS microphone directly; we cannot insert an
 * audio filter in front of it. So the gate is NOT an audio filter. Instead we
 * track mic level (dB) from a parallel AnalyserNode and use it as a *decision
 * filter* on recognition results.
 *
 * Timing matters: Chrome delivers a final result roughly 0.5–1.5 s AFTER the
 * speaker stops, so the last `windowMs` before the result is usually silence.
 * Callers should therefore judge an utterance by `peakSince(utteranceStart)`,
 * the loudest moment while it was being spoken, not by `peakDb(now)`.
 */
export class NoiseGate {
  private readonly windowMs: number;
  private readonly retainMs: number;
  private samples: Array<{ t: number; db: number }> = [];

  constructor(windowMs = 800, retainMs = 15_000) {
    this.windowMs = windowMs;
    this.retainMs = Math.max(retainMs, windowMs);
  }

  push(db: number, now: number): void {
    this.samples.push({ t: now, db });
    this.prune(now);
  }

  /** Peak dB within the last `windowMs` ending at `now`; -100 when empty. */
  peakDb(now: number): number {
    return this.peakSince(now - this.windowMs, now);
  }

  /** Peak dB between `since` and `now` (bounded by the retention window); -100 when empty. */
  peakSince(since: number, now: number): number {
    this.prune(now);
    let peak = -100;
    for (const s of this.samples) if (s.t >= since && s.t <= now && s.db > peak) peak = s.db;
    return peak;
  }

  isOpen(thresholdDb: number, now: number): boolean {
    return this.peakDb(now) >= thresholdDb;
  }

  /** True when the utterance spoken since `since` was loud enough. */
  isOpenSince(thresholdDb: number, since: number, now: number): boolean {
    return this.peakSince(since, now) >= thresholdDb;
  }

  private prune(now: number): void {
    const cutoff = now - this.retainMs;
    let i = 0;
    while (i < this.samples.length && this.samples[i].t < cutoff) i++;
    if (i > 0) this.samples.splice(0, i);
  }
}
