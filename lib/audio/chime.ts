export type ChimeKind = "enter" | "confirm" | "alert";

let sharedCtx: AudioContext | null = null;

function getCtx(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (sharedCtx && sharedCtx.state !== "closed") return sharedCtx;
  const w = window as unknown as {
    AudioContext?: typeof AudioContext;
    webkitAudioContext?: typeof AudioContext;
  };
  const Ctor = w.AudioContext ?? w.webkitAudioContext;
  if (!Ctor) return null;
  try {
    sharedCtx = new Ctor();
  } catch {
    sharedCtx = null;
  }
  return sharedCtx;
}

/**
 * Create/resume the shared AudioContext inside a user gesture (mic tap,
 * simulator click). Chrome's autoplay policy keeps a context created later,
 * outside a gesture, suspended, so the chime would never sound.
 */
export function unlockChime(): void {
  try {
    const ctx = getCtx();
    if (ctx && ctx.state === "suspended") void ctx.resume().catch(() => undefined);
  } catch {
    /* best effort */
  }
}

function tone(
  ctx: AudioContext,
  freq: number,
  type: OscillatorType,
  start: number,
  dur: number,
  peak: number,
): void {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, start);
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(peak, start + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(start);
  osc.stop(start + dur + 0.02);
}

export function playChime(kind: ChimeKind): void {
  try {
    const ctx = getCtx();
    if (!ctx) return;
    const run = () => {
      const t0 = ctx.currentTime + 0.01;
      const d = 0.12;
      switch (kind) {
        case "enter":
          tone(ctx, 660, "sine", t0, d, 0.25);
          tone(ctx, 880, "sine", t0 + d, d, 0.25);
          break;
        case "confirm":
          tone(ctx, 880, "sine", t0, d, 0.25);
          tone(ctx, 1320, "sine", t0 + d, d, 0.25);
          break;
        case "alert":
          tone(ctx, 440, "triangle", t0, d, 0.3);
          tone(ctx, 440, "triangle", t0 + d + 0.06, d, 0.3);
          break;
      }
    };
    if (ctx.state === "suspended") {
      ctx.resume().then(run, () => undefined);
    } else {
      run();
    }
  } catch {
    /* audio is best-effort */
  }
}
