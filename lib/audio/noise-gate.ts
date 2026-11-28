/**
 * Rolling-window peak noise gate.
 *
 * The Web Speech API reads the raw OS microphone directly; we cannot insert an
 * audio filter in front of it. So the gate is NOT an audio filter. Instead we
 * track mic level (dB) from a parallel AnalyserNode and use it as a *decision
 * filter* on recognition results: when a result arrives and the peak level over
 * the last `windowMs` stayed below the threshold, the result is tagged
 * "noise-gate" and dropped by the caller.
 */
export class NoiseGate {
  private readonly windowMs: number;
  private samples: Array<{ t: number; db: number }> = [];

  constructor(windowMs = 800) {
    this.windowMs = windowMs;
  }

  push(db: number, now: number): void {
    this.samples.push({ t: now, db });
    this.prune(now);
  }

  /** Peak dB within the window ending at `now`; -Infinity... clamped to -100 when empty. */
  peakDb(now: number): number {
    this.prune(now);
    let peak = -100;
    for (const s of this.samples) if (s.db > peak) peak = s.db;
    return peak;
  }

  isOpen(thresholdDb: number, now: number): boolean {
    return this.peakDb(now) >= thresholdDb;
  }

  private prune(now: number): void {
    const cutoff = now - this.windowMs;
    let i = 0;
    while (i < this.samples.length && this.samples[i].t < cutoff) i++;
    if (i > 0) this.samples.splice(0, i);
  }
}
