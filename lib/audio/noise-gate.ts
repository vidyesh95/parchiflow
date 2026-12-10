/**
 * Fixed floor for voice commands (write/done parchi, confirm). Utterances that
 * fail the conversation gate but peak at or above this level may still fire a
 * bare command, so a loud room or a PA cannot make the commands deaf. Never
 * 0 and never disabled; the conversation gate is a separate, user-set value.
 */
export const COMMAND_FLOOR_DB = -52;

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

  /**
   * Background level: the 20th-percentile sample over the retention window
   * (speech is intermittent, so the quieter samples approximate the room).
   * Returns null until ~1 s of samples exist.
   */
  floorDb(now: number): number | null {
    this.prune(now);
    if (this.samples.length < 30) return null;
    const sorted = this.samples.map((s) => s.db).toSorted((a, b) => a - b);
    return sorted[Math.floor(sorted.length * 0.2)];
  }

  /**
   * Gate decision for an utterance: open when its peak reaches the absolute
   * threshold OR stands at least `marginDb` above the room's background. The
   * relative rule copes with quiet laptop mics whose speech peaks sit well
   * below a fixed dBFS threshold.
   */
  passes(peak: number, thresholdDb: number, now: number, marginDb = 10): boolean {
    if (peak >= thresholdDb) return true;
    const floor = this.floorDb(now);
    return floor !== null && peak - floor >= marginDb;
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
